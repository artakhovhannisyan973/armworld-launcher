import java.lang.instrument.*;
import java.security.*;
import java.io.*;
public final class SingleSplashAgent {
 public static void premain(String args, Instrumentation instrumentation) {
  instrumentation.addTransformer(new ClassFileTransformer() {
   public byte[] transform(ClassLoader loader,String name,Class<?> type,ProtectionDomain domain,byte[] bytes) {
    if(!"cpw/mods/fml/client/SplashProgress$3".equals(name)) return null;
    try {
     StringBuilder hash=new StringBuilder();
     for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))hash.append(String.format("%02x",b&255));
     if(!hash.toString().equals("7ff5c93a42018cdb57af6ad3820d970576ddb2c0026b88155449e70398ad208e")) throw new IOException("Unexpected Forge splash version");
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
        if((result[code+114]&255)!=0xa7)throw new IOException("Unexpected splash bytecode");
        // Exit the progress-bar iterator after its first entry.
        result[code+115]=0;result[code+116]=19;
        System.out.println("[ARM WORLD] Single splash progress enabled");
        return result;
       }
       in.skipBytes(len);
      }
     }
     throw new IOException("Splash method not found");
    } catch(Exception e) {System.err.println("[ARM WORLD] Splash adjustment skipped: "+e);return null;}
   }
  });
 }
 private static void skipAttributes(DataInputStream in)throws IOException {
  int n=in.readUnsignedShort();for(int i=0;i<n;i++){in.readUnsignedShort();int len=in.readInt();while(len>0){int skipped=in.skipBytes(len);if(skipped<=0)throw new EOFException();len-=skipped;}}
 }
}
