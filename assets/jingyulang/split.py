"""Register the generated chibi sheets on a common 2x transparent artboard."""
import json
from pathlib import Path
import numpy as np
import cv2 as cv
from PIL import Image, ImageDraw, ImageFont
ROOT=Path(__file__).resolve().parent
OUT=ROOT.parents[1]/'dsh-jingyulang'/'assets'
cfg=json.loads((OUT/'manifest.json').read_text(encoding='utf8'))
body=cfg['bodies']['chibi']
base='character/chibi/'
index={}
size=(2048,3072)
def load(name):
    a=np.array(Image.open(ROOT/(name+'.png')).convert('RGBA'))
    a[a[:,:,3]<18]=0
    a[:,:,3][a[:,:,3]>=246]=255
    return a
def rect(src,x,y,r,b):
    return poly(src,[(x,y),(r,y),(r,b),(x,b)])
def poly(src,points):
    m=np.zeros(src.shape[:2],np.uint8)
    cv.fillPoly(m,[np.array(points,np.int32)],255)
    return m
def cut(src,m):
    a=src.copy()
    a[:,:,3]=cv.min(a[:,:,3],m)
    a[a[:,:,3]==0]=0
    return Image.fromarray(a)
def save(im,path):
    path.parent.mkdir(parents=True,exist_ok=True)
    im.save(path,compress_level=3)
def bounds(im):
    return im.getchannel('A').point(lambda v: 255 if v>=128 else 0).getbbox()
def emit(rel,sprite,x,y,w=None,h=None,edge=None):
    if w is not None: sprite=sprite.resize((round(w),round(h)),Image.Resampling.LANCZOS)
    if edge:
        k,pos=edge
        y=pos-bounds(sprite)[k]
    page=Image.new('RGBA',size)
    page.alpha_composite(sprite,(round(x),round(y)))
    box=page.getbbox()
    assert box,rel
    index[rel]=[box[0],box[1],box[2]-box[0],box[3]-box[1]]
    save(page,OUT/rel)
    save(page.crop(box),OUT/'sprites'/rel)
def char(name,*args,**kw):
    emit(base+name+'.png',*args,**kw)
parts=load('chibi_parts')
n,labels,stats,_=cv.connectedComponentsWithStats((parts[:,:,3]>18).astype(np.uint8))
def part(x,y):
    k=labels[y,x]
    assert k,(x,y)
    px,py,w,h,count=stats[k]
    a=parts[py:py+h,px:px+w].copy()
    a[labels[py:py+h,px:px+w]!=k]=0
    return Image.fromarray(a)
a=load('chibi_whiteshirt')
# Align the hair of the actual neutral pose to its original silhouette. One pixel unit in the face corresponds to 960/551 on the 2x canvas.
S=960/551
def headxy(x,y):return round(1024+S*(x-497)),round(96+S*(y-65))
def crop_at(im,ratio,loc,fn,**kw):
    l,t,r,b=im.getbbox()
    fn(im.crop((l,t,r,b)),*loc(l,t),(r-l)*ratio,(b-t)*ratio,**kw)
def head():
    char('hair/back_hair',part(860,166),472,117,1108,960)
    # Blank face from the parts plate; the bottom alpha edge is the chin.
    face=part(1321,242).resize((607,564),Image.Resampling.LANCZOS)
    # Restore the tiny nose highlight and warm cheek shading from the white shirt pose.
    for x,y,r,b in [(489,533,505,549),(370,548,421,578),(577,548,624,578)]:
        patch=Image.fromarray(a[y:b,x:r]).resize((round((r-x)*S),round((b-y)*S)))
        yy,xx=np.indices((patch.height,patch.width))
        feather=np.clip(2.6*(1-((xx/patch.width-.5)*2)**2-((yy/patch.height-.5)*2)**2),0,1)
        patch.putalpha(Image.fromarray((feather*255).astype('uint8')))
        dx,dy=headxy(x,y)
        face.alpha_composite(patch,(dx-720,dy-492))
    char('base/head_base',face,720,492,edge=(3,1056))
    edge=[(0,515),(237,506),(281,472),(313,536),(336,553),(378,547),(353,532),(375,534),(343,507),(362,509),(327,458),(352,482),(342,451),(353,398),(380,458),(377,422),(401,367),(406,413),(444,464),(434,429),(447,449),(487,502),(511,509),(490,488),(542,500),(502,418),(548,459),(527,385),(565,404),(530,362),(541,319),(567,305),(615,316),(645,384),(615,440),(648,421),(654,462),(633,502),(652,493),(626,528),(650,522),(622,547),(665,546),(707,471),(761,502),(1023,522)]
    hair=poly(a,[(0,0),(1023,0)]+edge[::-1])
    r,g,b=[a[:,:,j].astype(int) for j in range(3)]
    hair[(r>=b-5)&(rect(a,295,278,714,568)>0)]=0
    hair &= ~poly(a,[(0,500),(280,471),(310,559),(0,567)])
    hair &= ~poly(a,[(706,469),(1023,527),(1023,580),(667,557)])
    left=hair&poly(a,[(140,412),(280,323),(330,438),(386,551),(156,580)])
    right=hair&poly(a,[(664,370),(703,313),(811,455),(723,560),(612,558)])
    for name,m in [('front_hair',hair&~cv.erode(left|right,np.ones((13,13),np.uint8))),('side_hair_l',left),('side_hair_r',right)]:
        crop_at(cut(a,cv.GaussianBlur(m,(3,3),.5)),S,headxy,lambda *args,**kw:char('hair/'+name,*args,**kw),edge=(1,96) if name=='front_hair' else None)
    char('ears/ear_l',part(181,265),502,795,259,177)
    char('ears/ear_r',part(437,261),1287,795,259,177)
    char('body/tail',part(337,528),1165,1450,749,728)
    char('body/hand_l',part(1132,945),536,1835,158,195)
    char('body/hand_r',part(1352,926),1346,1835,158,195)
    char('base/neck',cut(a,rect(a,471,617,524,630)).crop((471,617,525,631)),954,995,140,147)
    char('base/body',cut(a,rect(a,421,681,576,951)).crop((421,681,577,952)),867,1193,311,598)
    lips=a[570:578,485:510].copy()
    lips[lips[:,:,0]>209]=0
    char('mouth/mouth_neutral',Image.fromarray(lips),1002,975,44,14)
    for label,x,y,w,h in [('small',151,943,48,18),('open',380,938,74,46),('surprised',618,938,50,62),('smile',846,945,77,16)]:
        char('mouth/mouth_'+label,part(x,y),1024-w/2,982-h/2,w,h)
    face={'headCenter':[1024,576],'pivot':[1024,1054],'nose':list(headxy(497,541)),'noseRadius':20,'cheekL':[841,951],'cheekR':[1207,951],
          'earL':[724,877],'earR':[1324,877],'mouth':[1024,982],'tailRoot':[1215,2025],'tailTip':[1692,1650],
          'armL':[781,1238],'armR':[1267,1238],'handL':[617,1860],'handR':[1431,1860]}
    for i,side in enumerate('lr'):
        X=863 if not i else 1185
        face['eye'+side.upper()]=[X,851]
        face['eyeBox'+side.upper()]=[X-95,786,190,147]
        for name,im,dx,dy,w,h in [
            ('eye_white',part(140 if not i else 350,756),-95,786,190,147),
            ('iris',part(534,767),-68,781,136,149),
            ('pupil',part(686,776),-20,830,40,49),
            ('highlight',part(790,766),-5 if not i else -26,807,27,27),
            ('eyelid_upper',part(981,743),-119,765,228,58),
            ('eyelid_lower',part(1185,794),-65,915,130,18),
            ('brow',part(1400,747),-113,683,180,21)]:
            if i and name in ('eyelid_upper','brow'):im=im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            char('eyes/'+name+'_'+side,im,X+dx,dy,w,h)
    body['face']=face
    body['anchorsCalibrated']=True

def outfit(i,entry):
    cid=entry['id']
    src=load('chibi_'+cid)
    folder='costume/'+cid+'/'
    # Independently register shoulders, cuffs, waist and soles on the master body.
    def garment(tag,m,shoe=False):
        im=cut(src,m)
        l,t,r,b=im.getbbox()
        sole=bounds(im)[3] if shoe else 1484
        sy=1920/(sole-615)
        emit(folder+tag+'.png',im.crop((l,t,r,b)),1024+(l-497)*2.07,1056+(t-615)*sy,
             (r-l)*2.07,(b-t)*sy,edge=(3,2976) if shoe else None)
    neckline=[(0,640),(427,640),(443,619),(462,618),(466,624),(498,634),(528,624),(537,617),(552,617),(563,640),(1023,640)]
    torso=poly(src,neckline+[(1023,1535),(0,1535)])
    # Remove the separate fluke and the hands from the clothing, keeping cuff overlap.
    tailx=[622,632,631,640,621,649][i]
    torso &= ~poly(src,[(726,702),(1023,702),(1023,1284),(tailx+14,1159),(tailx-4,1021),(646,1015),(646,993),(722,962)])
    if i==0:torso &= ~poly(src,[(623,1018),(617,1108),(610,1170),(708,1170),(684,1018)])
    if i==5:torso &= ~poly(src,[(642,989),(648,1050),(662,1090),(645,1110),(655,1140),(747,1150),(752,987)])
    cuff=[(0,977),(273,978),(310,987),(348,997),(352,1002),(343,1070),(0,1070)]
    if i==4:cuff=[(0,990),(333,990),(348,1024),(335,1071),(0,1071)]
    if i==5:cuff=[(0,967),(276,968),(294,977),(329,984),(339,985),(343,1020),(326,1070),(0,1070)]
    shoulder=[
        [(360,670),(418,698),(389,863),(395,917),(359,964),(344,1016)],
        [(380,677),(393,828),(379,891),(360,934),(347,1004)],
        [(380,680),(406,746),(384,858),(364,923),(347,1007)],
        [(401,669),(399,810),(384,871),(393,883),(389,905),(376,911),(373,929),(359,944),(357,955),(355,963),(347,1006)],
        [(375,678),(399,770),(391,853),(384,871),(379,890),(374,900),(366,920),(356,950),(346,988),(341,1005)],
        [(373,679),(395,734),(401,843),(381,904),(358,934),(348,995)]][i]
    for side in 'lr':
        def mirror(pts):return pts if side=='l' else [(990-x,y) for x,y in pts]
        torso &= ~poly(src,mirror(cuff))
        area=poly(src,mirror([(0,620),(shoulder[0][0]-10,619)]+shoulder+[(340,1075),(0,1075)]))
        if side=='r' and i==4:
            area=poly(src,[(592,665),(590,785),(598,855),(602,875),(607,900),(614,917),(620,930),(633,960),(643,998),(644,1050),(797,1050),(797,665)])
        if side=='r' and i==3:
            area=poly(src,[(592,662),(594,805),(609,871),(603,896),(621,905),(628,922),(617,944),(626,950),(645,1007),(654,1075),(799,1075),(799,662)])
        # Snap the seam to the transparent slot between torso and forearm.
        # A one-pixel strip on the wrong side becomes visible when raising an arm.
        if cid in ('shota','bartender','whiteshirt'):
            for row in range(860,985):
                x0,x1=(319,404) if side=='l' else (579,660)
                gap=np.flatnonzero(src[row,x0:x1,3]<64)
                if len(gap):
                    seam=x0+gap[len(gap)//2]
                    area[row,x0:seam]=255 if side=='l' else 0
                    area[row,seam:x1]=0 if side=='l' else 255
        sleeve=area&torso
        if cid=='shota':
            sleeve[983:]=0
        # Cuff and hem meet in the standing pose. Keep the cloth of the
        # apron/coat off the flying hand when the arm swings up.
        if i==5:
            sleeve &= ~poly(src,mirror([(344,975),(355,960),(400,958),(407,1110),(297,1110),(333,991)]))
            sleeve &= ~rect(src,0,987,1023,1100)
        elif i==0:
            sleeve &= ~poly(src,mirror([(366,954),(380,951),(414,978),(410,1016),(341,1012)]))
        _,cc,regions,_=cv.connectedComponentsWithStats(((src[:,:,3]>32)&(sleeve>0)).astype(np.uint8))
        sleeve &= cv.dilate(np.uint8(cc==1+regions[1:,4].argmax())*255,np.ones((3,3),np.uint8))
        garment('arm_'+side,sleeve)
        overlap=cv.erode(area,np.ones((9,9),np.uint8))
        overlap[738:]=area[738:]
        torso &= ~overlap
    if i==1:
        # Isolate the headset and cable along their dark piping.
        band=[(311,254),(356,198),(396,164),(458,136),(511,127),(559,129),(618,146),(671,176),(712,219),(735,259),(748,321),(752,378),(775,404),(784,444),(778,479),(758,504),(727,520),(700,523),(678,548),(648,569),(613,584),(586,591),(580,598),(557,599),(548,592),(548,578),(559,569),(575,568),(587,579),(613,575),(646,561),(673,540),(690,520),(671,507),(657,485),(655,442),(666,403),(688,376),(720,364),(712,327),(696,285),(675,246),(646,217),(607,188),(565,168),(516,159),(469,161),(410,178),(361,209)]
        crop_at(cut(src,poly(src,band)),S,headxy,lambda *args:emit(folder+'accessory.png',*args))
    elif i==5:
        bright=((src[:,:,0]>128)*255).astype(np.uint8)
        rim=bright&poly(src,[(300,219),(328,164),(390,122),(512,83),(627,105),(695,192),(697,276),(570,201),(547,174),(423,215),(319,277)])
        crop_at(cut(src,cv.dilate(rim,np.ones((3,3),np.uint8))),S,headxy,lambda *args:emit(folder+'accessory.png',*args))
    else:
        box=[(417,662,579,787),None,(521,728,592,820),(533,698,596,770),(520,708,590,787),None][i]
        acc=rect(src,*box)&torso
        garment('accessory',acc)
        torso &= ~cv.erode(acc,np.ones((8,8),np.uint8))
    waist=895
    garment('costume_base',torso&rect(src,0,waist,1023,1535),True)
    garment('costume_overlay',torso&rect(src,0,0,1023,waist+6))
    emit(folder+'lie_down.png',rest(i),74,2026,1900,950)

def rest(i):
    # Keep facial features, silhouette, fluke and canvas fixed across all resting outfits.
    atlas=load('rest_one')
    origin=atlas[:512]
    headMask=poly(origin,[(0,0),(603,0),(603,277),(540,288),(517,342),(545,363),(533,381),(485,390),(445,377),(430,396),(397,406),(377,414),(335,421),(296,431),(253,424),(207,416),(180,406),(148,386),(113,395),(0,398)])
    # The shirt version has no trim around the hands. Use it as the head donor.
    commonHead=cut(atlas[1024:1536],headMask)
    tail=load('rest_two')[:512]
    fluke=cut(tail,poly(tail,[(690,10),(941,10),(941,236),(838,319),(798,346),(778,368),(709,319),(673,305)]))
    commonTail=Image.new('RGBA',(1024,512))
    commonTail.alpha_composite(fluke,(13,-5))
    k=i%3
    tile=(atlas if i<3 else load('rest_two'))[512*k:512*(k+1)]
    # Map the lower clothing and sleeves to the shared line of the chin.
    if i>=3:
        tile=cv.warpAffine(tile,np.array([[1.,0,12],[0,1.,-12]]),(1024,512))
    if i>=3:upper=[(0,399),(139,387),(163,363),(292,412),(453,364),(490,318),(517,298),(688,292),(712,310),(747,330),(774,345),(788,358),(807,347),(853,311),(903,244),(1023,215)]
    else:
        upper=[(0,400),(123,393),(150,370),(290,408),(454,360),(510,331),(544,278),(696,230),(730,289),(762,335),(783,350),(815,349),(838,324),(858,325),(878,336),(909,308),(1023,257)]
    garment=cut(tile,poly(tile,upper+[(1023,500),(0,500)]))
    result=commonTail.copy()
    result.alpha_composite(garment)
    result.alpha_composite(commonHead)
    if i==1:
        headset=poly(tile,[(131,148),(170,103),(214,75),(263,59),(314,54),(365,60),(402,76),(447,108),(472,143),(494,187),(504,231),(530,254),(539,295),(532,329),(506,354),(470,361),(448,383),(412,401),(371,411),(356,422),(335,419),(333,405),(343,395),(367,395),(397,398),(430,385),(456,361),(430,341),(417,300),(426,264),(450,237),(470,227),(449,171),(417,137),(385,110),(340,90),(306,83),(265,85),(214,95),(174,115)])
        result.alpha_composite(cut(tile,headset))
    if i==5:
        rim=(tile[:,:,0]>132).astype(np.uint8)*255
        area=poly(tile,[(132,138),(177,57),(315,35),(417,66),(472,156),(457,183),(334,115),(181,158),(148,179)])
        result.alpha_composite(cut(tile,cv.dilate(rim&area,np.ones((3,3),np.uint8))))
    pixels=np.array(result)
    _,lab,regions,_=cv.connectedComponentsWithStats((pixels[:,:,3]>=25).astype(np.uint8))
    pixels[lab!=np.argmax(regions[1:,4])+1]=0
    return Image.fromarray(pixels)

# Map each 1254-square seated cutout to the common neck and floor. The head
# and its costume accessories are translated by the renderer, never flattened.
def seated():
    scale=1.58
    offset=cfg['poses']['tail_wrap']['headOffsetY']
    y0=1056+offset
    def place(x,y):
        return round(1024+(x-635)*scale),round(y0+(y-660)*scale)
    body['face']['wrapRoot']=list(place(770,934))
    def layer(rel,src,m):
        im=cut(src,cv.GaussianBlur(m,(3,3),.48))
        crop_at(im,scale,place,lambda *args:emit(rel+'.png',*args))

    # Never trace around the hands or the knees. Keep the entire unobstructed
    # sprite, including the rear return and both edges of the bend, in one PNG.
    # One affine registration for the whole tail, including the hidden arcs.
    # The left fluke rises beside the elbow, the right bend tucks behind the knee.
    tail=load('hug_tail')
    tx,ty=place(151,556+.024*(635-151))
    transform=np.array([[.585*scale,0,tx],[-.024*.585*scale,.505*scale,ty]])
    warped=cv.warpAffine(tail,transform,size,flags=cv.INTER_CUBIC)
    char('poses/tail_wrap_tail',Image.fromarray(warped),0,0)

    ref=load('hug_whiteshirt')
    left=[(463,901),(466,887),(476,870),(493,857),(511,850),(528,850),(544,855),(556,865),(565,883),(568,900),(565,917),(556,928),(548,931),(540,936),(529,937),(521,944),(507,945),(502,942),(494,944),(482,938),(472,925)]
    right=[(697,917),(697,907),(701,895),(709,884),(719,877),(736,870),(752,865),(770,867),(788,876),(802,893),(811,908),(809,931),(798,950),(784,962),(770,969),(754,969),(749,963),(738,963),(729,955),(719,954),(708,944),(707,938),(698,929)]
    hands=cv.dilate(poly(ref,left)|poly(ref,right),np.ones((4,4),np.uint8))
    layer(base+'poses/tail_wrap_hand',ref,hands)

    # Trace the foreground from the actual clothes. Shoes overlap only the
    # lower contour. Forearms cross the returning arc, with the palms above.
    for c in cfg['costumes']:
        cid=c['id']
        src=load('hug_'+cid)
        folder='costume/'+cid+'/'
        neck=[(362,715),(492,704),(568,674),(586,659),(601,645),(671,645),(688,660),(720,678),(787,695),(920,728)]
        shoulder=poly(src,neck+[(905,778),(858,832),(807,871),(757,890),(662,904),(544,904),(437,880),(423,824),(419,779)])
        # Do not let the original blue fluke or original hair travel with a sleeve.
        shoulder &= ~poly(src,[(310,615),(510,615),(504,704),(497,733),(481,754),(449,775),(422,792),(412,830),(310,859)])
        shoulder &= ~rect(src,528,611,750,655)
        shoulder &= ~poly(src,[(849,827),(921,818),(908,905),(812,918)])
        shoulder &= ~cv.erode(hands,np.ones((8,8),np.uint8))
        hem=[(372,980),(413,944),(464,968),(508,984),(560,1000),(612,1015),(666,1018),(716,1000),(779,989),(843,1010),(920,1063)]
        lap=poly(src,[(225,997)]+hem+[(997,1090),(990,1253),(230,1253)])
        layer(folder+'tail_wrap_body',src,shoulder|lap)
        # Sleeve edge at the outside of the screen-right palm.
        edge={
          'prince':[(875,832),(871,876),(856,903),(831,918),(808,930)],
          'suit':[(871,831),(876,866),(864,891),(843,917),(814,931)],
          'whiteshirt':[(851,826),(863,858),(850,884),(836,899),(817,925),(805,932)],
          'bartender':[(866,828),(872,852),(868,876),(850,899),(816,922)],
          'shota':[(849,831),(835,841),(826,850),(831,871),(825,893),(806,911)],
          'maleservant':[(872,829),(865,854),(838,875),(829,889),(828,911),(803,915)],
        }[cid]
        sleeve=poly(src,[(692,785),(807,764),(852,788)]+edge+[(785,910),(725,886),(698,877)])
        cuff=poly(src,[(428,796),(530,779),(552,878),(514,900),(466,907),(438,885),(420,855)])
        knees=[(259,1000),(373,998),(395,1001),(419,985),(446,977),(480,976),(516,989),(539,1004),(596,1027),(649,1028),(683,1019),(732,992),(758,983),(787,981),(819,990),(848,1007),(869,1007),(892,1017),(908,1030),(924,1050),(938,1084)]
        if cid=='shota':
            knees[3:9]=[(409,988),(446,975),(488,980),(540,1006),(594,1020),(649,1024)]
        if cid=='bartender':
            knees[3:15]=[(435,969),(450,943),(480,944),(486,972),(568,995),(707,994),(747,988),(797,956),(813,931),(844,916),(863,935),(849,968)]
        if cid=='maleservant':
            knees[3:15]=[(397,979),(413,954),(449,976),(496,988),(561,1018),(638,1025),(705,997),(768,981),(813,975),(830,988),(839,1006)]
        legs=poly(src,knees+[(981,1253),(248,1253)])
        # The dark return of the U passes behind the shirt. Trace the *front*
        # edge of the new tail under the palms for the overlap at the waist.
        chest=poly(src,[(531,805),(739,786),(759,862),(708,883),(667,886),
                        (619,887),(579,887),(552,884)])
        # Only the knees overlap the front span. Keep the middle of the
        # lower edge unobstructed between them.
        if cid not in ('bartender','maleservant'):
            legs &= ~poly(src,[(422,952),(439,978),(463,977),(480,979),(499,986),(516,998),
                               (543,1023),(583,1052),(620,1066),(666,1054),(684,1035),
                               (702,1017),(718,1004),(735,994),(752,986),(770,982),(783,954)])
        # Follow the trouser edge, rejecting remnants of the flat art's original blue.
        blue=src[:,:,2].astype(np.int16)
        red=src[:,:,0].astype(np.int16)
        if cid not in ('bartender','maleservant'):
            legs[(blue-red>113)&(blue>155)]=0
        foreground=(sleeve|cuff|legs|chest)&~cv.erode(hands,np.ones((7,7),np.uint8))
        layer(folder+'tail_wrap_front',src,foreground)

def assemble(c):
    im=Image.new('RGBA',size)
    for layer in body['layers']:
        rel=layer['src'].format(body='chibi',costume=c['id'])
        sprite=Image.open(OUT/'sprites'/rel)
        im.alpha_composite(sprite,tuple(index[rel][:2]))
    save(im,OUT/c['preview'])
    assert bounds(im)[1::2]==(96,2976), (c['id'],bounds(im))
if __name__=='__main__':
    head()
    seated()
    for i,c in enumerate(cfg['costumes']):
        outfit(i,c)
        assemble(c)
    (OUT/'manifest.json').write_text(json.dumps(cfg,indent=2,ensure_ascii=False)+'\n',encoding='utf8',newline='\n')
    (OUT/'sprites'/'index.json').write_text(json.dumps(index,indent=1),encoding='utf8')
