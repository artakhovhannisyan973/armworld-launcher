import java.lang.instrument.*;
import java.security.*;
import java.io.*;
public final class SingleSplashAgent {
 public static void premain(String args, Instrumentation instrumentation) {
  instrumentation.addTransformer(new ClassFileTransformer() {
   public byte[] transform(ClassLoader loader,String name,Class<?> type,ProtectionDomain domain,byte[] bytes) {
    if(!"cpw/mods/fml/client/SplashProgress$3".equals(name)) return null;
    try {
     bytes=bytes.clone();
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
       if(method.equals("run") && desc.equals("()V") && attr.equals("Code")) {
        int code=pos+8;
        int length=((bytes[pos+4]&255)<<24)|((bytes[pos+5]&255)<<16)|((bytes[pos+6]&255)<<8)|(bytes[pos+7]&255);
        int jump=-1, target=-1, matches=0;
        for(int k=code+5;k+6<code+length;k++) {
         if((bytes[k-5]&255)!=0xb9 || (bytes[k]&255)!=0xc0 ||
            (bytes[k+3]&255)!=0x4c || (bytes[k+4]&255)!=0xa7) continue;
         int g=k+4;
         int back=(short)(((bytes[g+1]&255)<<8)|(bytes[g+2]&255));
         if(back>=0 || back < -60) continue;
         for(int q=g-1;q>=Math.max(code,g-40);q--) {
          if((bytes[q]&255)!=0x99)continue;
          int offset=(short)(((bytes[q+1]&255)<<8)|(bytes[q+2]&255));
          int t=q+offset;
          if(offset>0 && t>g+3 && t<g+32) {jump=g;target=t;matches++;break;}
         }
        }
        if(matches!=1)throw new IOException("Unexpected progress iterator: "+matches);
        int offset=target-jump;
        bytes[jump+1]=(byte)(offset>>8);bytes[jump+2]=(byte)offset;
       }
       if(method.equals("drawBar") && desc.equals("(Lcpw/mods/fml/common/ProgressManager$ProgressBar;)V") && attr.equals("Code")) {
        int code=pos+8;
        int length=((bytes[pos+4]&255)<<24)|((bytes[pos+5]&255)<<16)|((bytes[pos+6]&255)<<8)|(bytes[pos+7]&255);
        ByteArrayOutputStream body=new ByteArrayOutputStream();
        DataOutputStream b=new DataOutputStream(body);
        b.writeByte(0x2b); // load progress bar argument
        b.writeByte(0xb8);b.writeShort(count+5); // draw only the bottom bar
        b.writeByte(0xb1);
        byte[] newCode=body.toByteArray();
        ByteArrayOutputStream buffer=new ByteArrayOutputStream(bytes.length+128);
        DataOutputStream out=new DataOutputStream(buffer);
        out.write(bytes,0,8);out.writeShort(count+6);
        out.write(bytes,10,cpEnd-10);
        out.writeByte(1);out.writeUTF("SingleSplashAgent"); // count
        out.writeByte(7);out.writeShort(count); // count+1
        out.writeByte(1);out.writeUTF("drawProgress"); // count+2
        out.writeByte(1);out.writeUTF("(Ljava/lang/Object;)V"); // count+3
        out.writeByte(12);out.writeShort(count+2);out.writeShort(count+3); // count+4
        out.writeByte(10);out.writeShort(count+1);out.writeShort(count+4); // count+5
        out.write(bytes,cpEnd,pos-4-cpEnd);
        out.writeInt(12+newCode.length);
        out.writeShort(1);out.writeShort(2);out.writeInt(newCode.length);out.write(newCode);
        out.writeShort(0);out.writeShort(0);
        out.write(bytes,pos+len,bytes.length-pos-len);
        log("Forge progress replaced with bottom bar only");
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
 public static void drawProgress(Object bar) {
  try {
   int step=((Number)bar.getClass().getMethod("getStep").invoke(bar)).intValue();
   int steps=((Number)bar.getClass().getMethod("getSteps").invoke(bar)).intValue();
   float fraction=steps<=0?0f:Math.max(0f,Math.min(1f,(float)step/steps));
   int w=org.lwjgl.opengl.Display.getWidth(), h=org.lwjgl.opengl.Display.getHeight();
   if(w<5 || h<25)return;
   org.lwjgl.opengl.GL11.glPushAttrib(org.lwjgl.opengl.GL11.GL_ALL_ATTRIB_BITS);
   org.lwjgl.opengl.GL11.glMatrixMode(org.lwjgl.opengl.GL11.GL_PROJECTION);
   org.lwjgl.opengl.GL11.glPushMatrix();
   org.lwjgl.opengl.GL11.glLoadIdentity();
   org.lwjgl.opengl.GL11.glOrtho(0,w,h,0,-1,1);
   org.lwjgl.opengl.GL11.glMatrixMode(org.lwjgl.opengl.GL11.GL_MODELVIEW);
   org.lwjgl.opengl.GL11.glPushMatrix();
   org.lwjgl.opengl.GL11.glLoadIdentity();
   org.lwjgl.opengl.GL11.glDisable(org.lwjgl.opengl.GL11.GL_TEXTURE_2D);
   org.lwjgl.opengl.GL11.glDisable(org.lwjgl.opengl.GL11.GL_DEPTH_TEST);
   org.lwjgl.opengl.GL11.glDisable(org.lwjgl.opengl.GL11.GL_BLEND);
   org.lwjgl.opengl.GL11.glShadeModel(org.lwjgl.opengl.GL11.GL_SMOOTH);
   quad(1,h-23,w-1,h-3,0.35f,0.35f,0.35f,0.35f,0.35f,0.35f);
   quad(2,h-22,w-2,h-4,0.92f,0.92f,0.92f,0.92f,0.92f,0.92f);
   if(fraction>0)quad(2,h-22,2+(w-4)*fraction,h-4,0.05f,0.01f,0.01f,0.75f*fraction+0.05f,0.06f,0.06f);
   org.lwjgl.opengl.GL11.glPopMatrix();
   org.lwjgl.opengl.GL11.glMatrixMode(org.lwjgl.opengl.GL11.GL_PROJECTION);
   org.lwjgl.opengl.GL11.glPopMatrix();
   org.lwjgl.opengl.GL11.glMatrixMode(org.lwjgl.opengl.GL11.GL_MODELVIEW);
   org.lwjgl.opengl.GL11.glPopAttrib();
  } catch(Throwable ignored) {}
 }
 private static void quad(float x,float y,float r,float b,float r1,float g1,float b1,float r2,float g2,float b2) {
  org.lwjgl.opengl.GL11.glBegin(org.lwjgl.opengl.GL11.GL_QUADS);
  org.lwjgl.opengl.GL11.glColor3f(r1,g1,b1);
  org.lwjgl.opengl.GL11.glVertex2f(x,y);org.lwjgl.opengl.GL11.glVertex2f(x,b);
  org.lwjgl.opengl.GL11.glColor3f(r2,g2,b2);
  org.lwjgl.opengl.GL11.glVertex2f(r,b);org.lwjgl.opengl.GL11.glVertex2f(r,y);
  org.lwjgl.opengl.GL11.glEnd();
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
