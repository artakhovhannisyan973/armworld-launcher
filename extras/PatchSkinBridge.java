import java.nio.file.*;
import org.objectweb.asm.*;
import org.objectweb.asm.tree.*;
public class PatchSkinBridge {
 public static void main(String[] args) throws Exception {
  ClassNode c=new ClassNode();
  new ClassReader(Files.readAllBytes(Paths.get(args[0]))).accept(c,0);
  int count=0;
  for(Object item:c.methods) { MethodNode m=(MethodNode)item; if(m.name.equals("getTabMenuResourceLocation") && m.desc.equals("(Ljava/lang/String;ZI)Lnet/minecraft/util/ResourceLocation;")) {
   LabelNode fallback=new LabelNode();
   InsnList code=new InsnList();
   code.add(new VarInsnNode(Opcodes.ALOAD,1));
   code.add(new MethodInsnNode(Opcodes.INVOKESTATIC,"am/armworld/tabfaces/ArmWorldSkinBridge","texture","(Ljava/lang/String;)Ljava/lang/Object;",false));
   code.add(new InsnNode(Opcodes.DUP));
   code.add(new JumpInsnNode(Opcodes.IFNULL,fallback));
   code.add(new TypeInsnNode(Opcodes.CHECKCAST,"net/minecraft/util/ResourceLocation"));
   code.add(new InsnNode(Opcodes.ARETURN));
   code.add(fallback);
   code.add(new FrameNode(Opcodes.F_SAME1,0,null,1,new Object[]{"java/lang/Object"}));
   code.add(new InsnNode(Opcodes.POP));
   m.instructions.insert(code);
   count++;
  }
  } if(count!=1) throw new IllegalStateException("Unexpected method count: "+count);
  ClassWriter w=new ClassWriter(ClassWriter.COMPUTE_MAXS); c.accept(w);
  Files.write(Paths.get(args[1]),w.toByteArray());
 }
}
