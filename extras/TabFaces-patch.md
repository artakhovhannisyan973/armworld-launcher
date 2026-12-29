# TabFaces chat compatibility

Upstream source: https://github.com/AngelicIndustries/TabFaces/tree/1.0.16
Upstream license: LGPL-3.0 (see TabFaces-LICENSE.txt).

PatchTabFaces.java modifies the TabbyChat mixin in the upstream 1.0.16 jar.
It uses the sender name from the /msg click event as the insertion point
when the chat format has no angle brackets. The original jar is distributed
at https://edge.forgecdn.net/files/8185/707/tabfaces-1.0.16.jar .

Extract org/fentanylsolutions/tabfaces/mixins/late/tabbychat/MixinGuiNewChatTC.class,
compile PatchTabFaces.java with ASM 5 (asm-debug-all), run PatchTabFaces with
the extracted class and output class paths, and replace that class in the jar.
The bundled jar contains this modified class.
