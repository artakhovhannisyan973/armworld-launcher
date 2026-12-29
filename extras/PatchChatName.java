import java.nio.file.*;
import org.objectweb.asm.*;
import org.objectweb.asm.tree.*;
public class PatchChatName {
 public static void main(String[] args) throws Exception {
  ClassNode c=new ClassNode(); new ClassReader(Files.readAllBytes(Paths.get(args[0]))).accept(c,0);
  int guards=0, calls=0;
  for(Object obj:c.methods) {
   MethodNode m=(MethodNode)obj;
   if(!m.name.equals("injectedDrawStringWithFace")) continue;
   for(AbstractInsnNode n=m.instructions.getFirst();n!=null;n=n.getNext()) {
    if(n.getOpcode()==Opcodes.IF_ICMPLE) {
     AbstractInsnNode prev=n.getPrevious();
     if(prev!=null && prev.getOpcode()==Opcodes.ICONST_2) {
      InsnNode replacement=new InsnNode(Opcodes.POP2); m.instructions.set(n,replacement); n=replacement; guards++;
     }
    }
    if(n instanceof MethodInsnNode) {
     MethodInsnNode call=(MethodInsnNode)n;
     if(call.name.equals("findUsernameInClickEvents")) {
      InsnList add=new InsnList();
      add.add(new VarInsnNode(Opcodes.ALOAD,2));
      add.add(new MethodInsnNode(Opcodes.INVOKESTATIC,"am/armworld/tabfaces/ArmWorldChatName","choose","(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;",false));
      m.instructions.insert(n,add); calls++;
     }
    }
   }
  }
  if(guards!=1 || calls!=1) throw new IllegalStateException("guards="+guards+" calls="+calls);
  ClassWriter w=new ClassWriter(ClassWriter.COMPUTE_MAXS);c.accept(w);Files.write(Paths.get(args[1]),w.toByteArray());
 }
}
