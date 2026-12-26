from export_psd import ROOT,OUT,cfg
from PIL import Image,ImageDraw,ImageFont
im=Image.new('RGB',(2160,718),'#f1f6fc')
draw=ImageDraw.Draw(im)
names=['贵族王子','西装','白衬衫','调酒师','蓝白校服','小男仆']
title=ImageFont.truetype('msyhbd.ttc',33)
label=ImageFont.truetype('msyh.ttc',24)
small=ImageFont.truetype('msyh.ttc',17)
draw.text((48,26),'鲸鱼郎   /   三头身 Q 版',font=title,fill='#182b54')
draw.text((2112,35),'J I N G Y U L A N G      /      0 1   —   0 6',font=small,anchor='ra',fill='#52769b')
draw.line((48,92,2112,92),fill='#c7d8ea',width=2)
for i,cost in enumerate(cfg['costumes']):
    x=180+i*360
    a=Image.open(OUT/cost['preview']).resize((352,528),Image.Resampling.LANCZOS)
    im.paste(a,(x-176,108),a)
    draw.text((x,660),names[i],anchor='mm',font=label,fill='#1a3867')
im.save(ROOT/'overview.png')
# Measure actual visible bounds, independently of nominal metadata.
import json
def alpha_limits(rel):
    im=Image.open(OUT/rel)
    return im.getchannel('A').point(lambda a:255 if a>=128 else 0).getbbox()
crown=alpha_limits('character/chibi/hair/front_hair.png')[1]
chin=alpha_limits('character/chibi/base/head_base.png')[3]
table={}
for c in cfg['costumes']:
    l,t,r,b=alpha_limits(c['preview'])
    assert t==crown and b-t==3*(chin-t)
    table[c['id']]={'crown':t,'chin':chin,'sole':b,'head':chin-t,'height':b-t,'units':(b-t)/(chin-t)}
print(table)
(ROOT/'measurements.json').write_text(json.dumps(table,indent=2),encoding='utf8')
sheet=Image.new('RGB',(2130,1140),'#f3f7fc')
d=ImageDraw.Draw(sheet)
d.text((54,27),'鲸鱼郎    /    3.0 头身实测',font=title,fill='#182b54')
d.text((2056,40),'头高 960 px     全身 2880 px     ·     2880 ÷ 960 = 3.00',font=label,fill='#1a3867',anchor='ra')
for i,c in enumerate(cfg['costumes']):
    tile=Image.open(OUT/c['preview']).crop((350,0,1966,3072)).resize((480,912),Image.Resampling.LANCZOS)
    x=350+573*i if i<3 else 0
    if i<3:
        sheet.paste(tile,(x-94,102),tile)
        d.text((x+146,1042),names[i],font=label,fill='#182b54',anchor='mm')
for i,y in enumerate([crown,chin,chin+960,chin+1920]):
    at=102+round(y*912/3072)
    for x in range(210,2040,17): d.line((x,at,x+8,at),fill='#319cc8',width=2)
    d.text((32,at),['发冠','下巴','二头','鞋底'][i]+'   '+str(y),anchor='lm',font=label,fill='#1a3867')
    if i<3:d.text((146,at+143),'960 px',anchor='mm',font=small,fill='#2785aa')
d.text((1065,1092),'测量基于不透明度 ≥ 128 的像素边界，排除可拆卸的头饰。六套服装使用相同的测量标准。',anchor='mm',font=small,fill='#456484')
sheet.save(ROOT/'ruler.png')

