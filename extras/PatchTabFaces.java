import java.nio.file.*;
import org.objectweb.asm.*;
import org.objectweb.asm.tree.*;
public class PatchTabFaces {
 public static void main(String[] args) throws Exception {
  ClassNode c=new ClassNode(); new ClassReader(Files.readAllBytes(Paths.get(args[0]))).accept(c,0);
  int count=0;
  for(MethodNode m:c.methods) if(m.name.equals("injectedDrawStringWithFace")) {
   for(AbstractInsnNode n=m.instructions.getFirst();n!=null;n=n.getNext()) {
    if(n instanceof MethodInsnNode) {
     MethodInsnNode call=(MethodInsnNode)n;
     if(call.owner.equals("java/lang/String") && call.name.equals("indexOf") && call.desc.equals("(I)I")) {
      AbstractInsnNode prev=n.getPrevious();
      if(prev instanceof IntInsnNode && ((IntInsnNode)prev).operand==60) {
       m.instructions.set(prev,new VarInsnNode(Opcodes.ALOAD,12));
       call.desc="(Ljava/lang/String;)I"; count++;
      }
     }
    }
   }
  }
  if(count!=1) throw new IllegalStateException("Unexpected patch count: "+count);
  ClassWriter w=new ClassWriter(ClassWriter.COMPUTE_MAXS);c.accept(w);Files.write(Paths.get(args[1]),w.toByteArray());
 }
}
