import java.lang.instrument.*;
import java.security.*;
import java.io.*;
public final class SingleSplashAgent {
 public static void premain(String args, Instrumentation instrumentation) {
  instrumentation.addTransformer(new ClassFileTransformer() {
   public byte[] transform(ClassLoader loader,String name,Class<?> type,ProtectionDomain domain,byte[] bytes) {
    if(!"cpw/mods/fml/client/SplashProgress$3".equals(name)) return null;
    try {
     byte[] result=bytes.clone();
     ByteArrayInputStream raw=new ByteArrayInputStream(result);
     DataInputStream in=new DataInputStream(raw);
     in.readInt();in.readUnsignedShort();in.readUnsignedShort();
     int count=in.readUnsignedShort();String[] utf=new String[count];
     for(int i=1;i<count;i++) {
      int tag=in.readUnsignedByte();
      switch(tag) {
       case 1:utf[i]=in.readUTF();break;
       case 3:case 4:in.readInt();break;
       case 5:case 6:in.readLong();i++;break;
       case 7:case 8:case 16:in.readUnsignedShort();break;
       case 9:case 10:case 11:case 12:case 18:in.readInt();break;
       case 15:in.readUnsignedByte();in.readUnsignedShort();break;
       default:throw new IOException("Unknown constant pool tag");
      }
     }
     in.readUnsignedShort();in.readUnsignedShort();in.readUnsignedShort();
     int interfaces=in.readUnsignedShort();for(int i=0;i<interfaces;i++)in.readUnsignedShort();
     int fields=in.readUnsignedShort();
     for(int i=0;i<fields;i++){in.readUnsignedShort();in.readUnsignedShort();in.readUnsignedShort();skipAttributes(in);}
     int methods=in.readUnsignedShort();
     for(int i=0;i<methods;i++) {
      in.readUnsignedShort();String method=utf[in.readUnsignedShort()];String desc=utf[in.readUnsignedShort()];
      int attrs=in.readUnsignedShort();
      for(int j=0;j<attrs;j++) {
       String attr=utf[in.readUnsignedShort()];int len=in.readInt();
       int pos=result.length-raw.available();
       if(method.equals("run")&&desc.equals("()V")&&attr.equals("Code")) {
        int code=pos+8;
        int length=((result[pos+4]&255)<<24)|((result[pos+5]&255)<<16)|((result[pos+6]&255)<<8)|(result[pos+7]&255);
        int jump=-1, target=-1, matches=0;
        // Forge remaps this class before the JVM defines it. Locate the iterator
        // structurally instead of comparing the original class-file hash.
        for(int k=code+5;k+3<code+length;k++) {
         if((result[k-5]&255)!=0xb9 || (result[k]&255)!=0xc0 ||
            (result[k+3]&255)!=0x4c || (result[k+4]&255)!=0xa7) continue;
         int g=k+4;
         int back=(short)(((result[g+1]&255)<<8)|(result[g+2]&255));
         if(back>=0 || back < -60) continue;
         for(int q=g-1;q>=Math.max(code,g-40);q--) {
          if((result[q]&255)!=0x99)continue;
          int offset=(short)(((result[q+1]&255)<<8)|(result[q+2]&255));
          int t=q+offset;
          if(offset>0 && t>g+3 && t<g+32) {jump=g;target=t;matches++;break;}
         }
        }
        if(matches!=1)throw new IOException("Unexpected iterator pattern: "+matches);
        int offset=target-jump;
        result[jump+1]=(byte)(offset>>8);result[jump+2]=(byte)offset;
        log("Single progress bar enabled");
        return result;
       }
       in.skipBytes(len);
      }
     }
     throw new IOException("Splash method not found");
    } catch(Exception e) {log("Splash adjustment skipped: "+e);return null;}
   }
  });
 }
 private static void log(String message) {
  try {
   File jar=new File(SingleSplashAgent.class.getProtectionDomain().getCodeSource().getLocation().toURI());
   try(FileWriter out=new FileWriter(new File(jar.getParentFile(),"armworld-splash-agent.log"),true)) {
    out.write(System.currentTimeMillis()+" "+message+System.lineSeparator());
   }
  } catch(Exception ignored) {}
 }
 private static void skipAttributes(DataInputStream in)throws IOException {
  int n=in.readUnsignedShort();for(int i=0;i<n;i++){in.readUnsignedShort();int len=in.readInt();while(len>0){int skipped=in.skipBytes(len);if(skipped<=0)throw new EOFException();len-=skipped;}}
 }
}
