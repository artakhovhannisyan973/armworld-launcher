import java.lang.instrument.*;
import java.security.*;
import java.io.*;
public final class SingleSplashAgent {
 public static void premain(String args, Instrumentation instrumentation) {
  instrumentation.addTransformer(new ClassFileTransformer() {
   public byte[] transform(ClassLoader loader,String name,Class<?> type,ProtectionDomain domain,byte[] bytes) {
    if(!"cpw/mods/fml/client/SplashProgress$3".equals(name)) return null;
    try {
     ByteArrayInputStream raw=new ByteArrayInputStream(bytes);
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
     int cpEnd=bytes.length-raw.available();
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
       int pos=bytes.length-raw.available();
       if(method.equals("drawBar") && desc.equals("(Lcpw/mods/fml/common/ProgressManager$ProgressBar;)V") && attr.equals("Code")) {
        int code=pos+8;
        int length=((bytes[pos+4]&255)<<24)|((bytes[pos+5]&255)<<16)|((bytes[pos+6]&255)<<8)|(bytes[pos+7]&255);
        if(length<80 || (bytes[code+22]&255)!=0xb8 || (bytes[code+25]&255)!=0xbb) throw new IOException("Unexpected font setup");
        int draw=-1;
        for(int k=code+28;k<code+Math.min(length,100);k++) {
         if((bytes[k]&255)==0xb6 && (bytes[k+3]&255)==0x57 && (bytes[k+4]&255)==0x11 &&
            (bytes[k+5]&255)==0x0d && (bytes[k+6]&255)==0xe1 &&
            (bytes[k+7]&255)==0xb8 && (bytes[k+10]&255)==0xb8) {draw=k;break;}
        }
        if(draw<0)throw new IOException("Unexpected font draw");
        ByteArrayOutputStream body=new ByteArrayOutputStream();
        DataOutputStream b=new DataOutputStream(body);
        b.write(bytes,code,25); // Push matrix, set color/scale, obtain splash font.
        b.writeByte(0x13);b.writeShort(count+1); // ldc_w new string
        b.writeByte(0x03);b.writeByte(0x03);b.writeByte(0x03);
        b.write(bytes,draw,13); // draw, pop result, disable texture and restore matrix.
        b.writeByte(0xb1);
        byte[] newCode=body.toByteArray();
        ByteArrayOutputStream buffer=new ByteArrayOutputStream(bytes.length+64);
        DataOutputStream out=new DataOutputStream(buffer);
        out.write(bytes,0,8);out.writeShort(count+2);
        out.write(bytes,10,cpEnd-10);
        out.writeByte(1);out.writeUTF("Reloading Resources...");
        out.writeByte(8);out.writeShort(count);
        out.write(bytes,cpEnd,pos-4-cpEnd);
        out.writeInt(12+newCode.length);
        out.writeShort(8);out.writeShort(2);out.writeInt(newCode.length);out.write(newCode);
        out.writeShort(0);out.writeShort(0);
        out.write(bytes,pos+len,bytes.length-pos-len);
        log("Forge progress replaced with Reloading Resources");
        return buffer.toByteArray();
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
