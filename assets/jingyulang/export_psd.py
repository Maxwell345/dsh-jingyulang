"""Photoshop PSD v1: RGB layers, transparency channels, editable positions and hidden alternatives."""
from pathlib import Path
import json
from struct import pack
from PIL import Image
ROOT=Path(__file__).resolve().parent
OUT=ROOT.parents[1]/'dsh-jingyulang'/'assets'
DEST=ROOT/'psd'
DEST.mkdir(exist_ok=True)
cfg=json.loads((OUT/'manifest.json').read_text(encoding='utf8'))
index=json.loads((OUT/'sprites'/'index.json').read_text(encoding='utf8'))
def block(b):
    return pack('>I',len(b))+b
def record(name,rel,hidden):
    if isinstance(rel,tuple):
        x,y,img=rel
        w,h=img.size
    else:
        x,y,w,h=index[rel]
        img=Image.open(OUT/'sprites'/rel)
    assert img.size==(w,h) and img.mode=='RGBA'
    # Pillow aligns raw channels to even offsets. Use transparent padding for odd crops.
    if (w*h)%2:
        w+=1
        padded=Image.new('RGBA',(w,h))
        padded.paste(img,(0,0))
        img=padded
    rec=pack('>4iH',y,x,y+h,x+w,4)
    data=[]
    for chan in (-1,0,1,2):
        pixels=img.getchannel('RGBA'[chan]).tobytes()
        rec+=pack('>hI',chan,len(pixels)+2)
        data.append(b'\0\0'+pixels)
    rec+=b'8BIMnorm'+bytes([255,0,2 if hidden else 0,0])
    label=bytes([len(name)])+name.encode('ascii')
    extra=bytes(8)+label+bytes(-len(label)%4)
    return rec+block(extra),b''.join(data)
def write(outfit):
    cid,b=outfit['id'],outfit['body']
    body=cfg['bodies'][b]
    def fmt(src):return src.format(body=b,costume=cid)
    entries=[(l['id'],fmt(l['src']),False) for l in body['layers']]
    entries.extend(('mouth_'+k,v,True) for k,v in body['mouths'].items() if k!='neutral')
    seat=cfg['poses']['tail_wrap']
    # The preview copy lets artists inspect the entire seated pose by toggling
    # the five hidden tail_wrap layers. Its source remains the common rig.
    head=Image.new('RGBA',(cfg['canvas']['width'],cfg['canvas']['height']))
    for l in body['layers']:
        if l['attach']=='head' or (l['id']=='accessory' and outfit.get('accessoryAttach')=='head'):
            rel=fmt(l['src'])
            x,y,_,_=index[rel]
            head.alpha_composite(Image.open(OUT/'sprites'/rel),(x,y+seat['headOffsetY']))
    box=head.getbbox()
    entries.append(('tail_wrap_body',fmt(seat['layers'][0]['src']),True))
    entries.append(('tail_wrap_head',(box[0],box[1],head.crop(box)),True))
    entries.extend((l['id'],fmt(l['src']),True) for l in seat['layers'][1:])
    entries.append(('lie_down',fmt(cfg['poses']['lie_down']['sources'][b]),True))
    assemble(cid,entries,Image.open(OUT/outfit['preview']))
def assemble(cid,entries,preview):
    records,channels=zip(*(record(*e) for e in entries))
    payload=pack('>h',-len(entries))+b''.join(records)+b''.join(channels)
    payload+=bytes(len(payload)%2)
    target=DEST/(cid+'.psd')
    with target.open('wb') as f:
        f.write(pack('>4sH6xHIIHH',b'8BPS',1,4,preview.height,preview.width,8,3))
        f.write(bytes(8))
        f.write(block(block(payload)+bytes(4)))
        f.write(bytes(2))
        for ch in 'RGBA': f.write(preview.getchannel(ch).tobytes())
    with Image.open(target) as check:
        assert check.size==preview.size
        assert len(check.layers)==len(entries),len(check.layers)
        assert {l[0] for l in check.layers}=={e[0] for e in entries}
        check.load()
        print(cid,'layers',len(check.layers),'bytes',target.stat().st_size)
if __name__=='__main__':
    for outfit in cfg['costumes']: write(outfit)

