from pathlib import Path
import struct,zipfile,os,hashlib

def patch_class(data, method_name, target_name, opcode, pop):
 b=bytearray(data)
 u2=lambda p:struct.unpack_from('>H',b,p)[0]
 u4=lambda p:struct.unpack_from('>I',b,p)[0]
 cp=[None]*u2(8); p=10; i=1
 while i<len(cp):
  tag=b[p];p+=1
  if tag==1:
   n=u2(p);p+=2;cp[i]=('utf',bytes(b[p:p+n]).decode('utf-8','replace'));p+=n
  elif tag in (3,4):p+=4
  elif tag in (5,6):p+=8;i+=1
  elif tag in (7,8,16,19,20):cp[i]=(tag,u2(p));p+=2
  elif tag in (9,10,11,12,17,18):cp[i]=(tag,u2(p),u2(p+2));p+=4
  elif tag==15:p+=3
  else:raise ValueError(tag)
  i+=1
 p+=6
 n=u2(p);p+=2+2*n
 def skip_member(p):
  n=u2(p+6);p+=8
  for _ in range(n):p+=6+u4(p+2)
  return p
 n=u2(p);p+=2
 for _ in range(n):p=skip_member(p)
 n=u2(p);p+=2;hits=0
 for _ in range(n):
  name=cp[u2(p+2)][1];attrs=u2(p+6);p+=8
  for _ in range(attrs):
   attr=cp[u2(p)][1];size=u4(p+2);start=p+6
   if name==method_name and attr=='Code':
    code=start+8;length=u4(start+4)
    for q in range(code,code+length-2):
     if b[q]!=opcode:continue
     ref=cp[u2(q+1)] if u2(q+1)<len(cp) else None
     if not ref or ref[0] not in (10,11):continue
     nt=cp[ref[2]]
     if nt and nt[0]==12 and cp[nt[1]][1]==target_name:
      if target_name=='logInGameStatic':
       if b[q-2]!=0x12:continue
       literal=cp[b[q-1]]
       if not literal or literal[0]!=8 or cp[literal[1]][1]!='invtweaks.loadconfig.done':continue
      b[q:q+3]=bytes([pop,0,0]);hits+=1
   p=start+size
 if hits!=1:raise ValueError(f'{method_name}: {hits} matches')
 return bytes(b)

def build(src,dst,entry,method,target,opcode,pop):
 with zipfile.ZipFile(src) as zin,zipfile.ZipFile(dst,'w') as zout:
  assert not any(n.upper().endswith(('.SF','.RSA','.DSA')) and n.upper().startswith('META-INF/') for n in zin.namelist())
  for info in zin.infolist():
   data=zin.read(info.filename)
   if info.filename==entry:data=patch_class(data,method,target,opcode,pop)
   zout.writestr(info,data)
 print(dst.name,hashlib.sha256(dst.read_bytes()).hexdigest().upper())

if __name__=='__main__':
 root=Path(os.environ['APPDATA'])/'.ArmWorld/mods'
 out=Path('armworld-launcher-source/src/assets')
 build(next(root.glob('Dynamic.Lights-1.3.9abugfix2024.jar')),out/'Dynamic.Lights-1.3.9abugfix2024.jar',
       'atomicstryker/dynamiclights/client/ForgeEventHandler.class','checkForOptifine','func_146227_a',0xb6,0x58)
 src=root/'InventoryTweaks-1.59-dev-152.jar'
 temp=out/'InventoryTweaks-patched.tmp'
 build(src,temp,'invtweaks/InvTweaksConfigManager.class','loadConfig','logInGameStatic',0xb8,0x57)
 temp.replace(out/'InventoryTweaks-1.59-dev-152.jar')
