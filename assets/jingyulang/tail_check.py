"""Visual check: sample the real alpha and upper rim of the uninterrupted lap tail."""
import numpy as np
from PIL import Image, ImageDraw, ImageFont,ImageChops,ImageFilter
import json
from pathlib import Path
out=Path(__file__).resolve().parent
base=out.parents[1]/'dsh-jingyulang'/'assets'
cfg=json.loads((base/'manifest.json').read_text(encoding='utf8'))
def compose(c):
    def read(layer): return Image.open(base/layer['src'].format(body='chibi',costume=c['id'])).convert('RGBA')
    sitting=cfg['poses']['tail_wrap']
    torso,tail,front,hands=[read(l) for l in sitting['layers']]
    head=Image.new('RGBA',torso.size)
    for l in cfg['bodies']['chibi']['layers']:
        if l['attach']=='head' or l['id']=='accessory' and c.get('accessoryAttach')=='head':
            head.alpha_composite(read(l),(0,sitting['headOffsetY']))
    torso.alpha_composite(head)
    torso.alpha_composite(tail)
    torso.alpha_composite(front)
    torso.alpha_composite(hands)
    return torso,tail,ImageChops.lighter(front.getchannel('A'),hands.getchannel('A'))
img,t,mask=compose(next(c for c in cfg['costumes'] if c['id']=='whiteshirt'))

img.save(out/'screenshots'/'whiteshirt_seated.png')
box=(198,1015,1839,3072)
sheet=Image.new('RGB',(2040,1115),'#f4f7fc')
d=ImageDraw.Draw(sheet)
title=ImageFont.truetype('msyhbd.ttc',34)
small=ImageFont.truetype('msyh.ttc',24)
d.text((54,33),'抱尾巴   /   白衬衫',font=title,fill='#1a304f')
d.text((1978,38),'红线标出被手和膝盖遮住的前段轮廓',font=small,fill='#9a3952',anchor='ra')
d.line((54,100,1985,100),fill='#bfd2ea',width=2)
# The inner rim has a cyan glint against the darker return. Sample its
# local vertical maximum instead of drawing a line between the hands.
alpha=t.getchannel('A').point(lambda v:255 if v>=128 else 0)
pixels=np.asarray(t)
curve=Image.new('L',t.size)
pen=ImageDraw.Draw(curve)
rim=[]
for x in range(774,1400):
    y=2320+int(pixels[2320:2445,x,1].argmax())
    rim.append((x,y))
pen.line(rim,fill=255,width=8)
edge=ImageChops.subtract(alpha.filter(ImageFilter.MaxFilter(9)),alpha.filter(ImageFilter.MinFilter(9)))
curve.paste(edge.crop((335,2460,1650,2720)),(335,2460))
# Include the narrowing shaft at the left wrist, before the two arcs overlap.
curve.paste(edge.crop((622,2250,775,2430)),(622,2250))
guide=Image.new('RGBA',t.size,'#e63253')
guide.putalpha(ImageChops.multiply(curve,mask))
masked=Image.alpha_composite(img,guide)
for j,(tile,label) in enumerate([(img,'合成效果'),(masked,'遮挡处轮廓'),(t,'独立尾巴层')]):
    p=344+676*j
    pic=tile.crop(box).resize((664,832),Image.Resampling.LANCZOS)
    sheet.paste(pic,(p-332,135),pic)
    d.text((p,1033),label,font=title,fill='#18345e',anchor='mm')
sheet.save(out/'tail_check.png')

