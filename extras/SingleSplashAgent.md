# Single Forge splash progress bar

SingleSplashAgent.java is a Java 8 instrumentation agent. It identifies the progress iterator in the remapped
Forge 10.13.4.1614 SplashProgress$3 class and uses only its first entry.
Diagnostics are appended to armworld-splash-agent.log in the game directory. The original Forge jar remains unchanged.
Compile with Java 8, then package SingleSplashAgent.class and
SingleSplashAgent$1.class in a jar with Premain-Class: SingleSplashAgent.
The launcher supplies a blank corner texture and keeps Mojang's default logo.
