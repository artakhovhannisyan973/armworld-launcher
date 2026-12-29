# Single Forge splash progress bar

SingleSplashAgent.java is a Java 8 instrumentation agent. It checks the SHA-256
of Forge 10.13.4.1614's SplashProgress$3 class and changes the progress iterator
to use only its first entry. The original Forge jar remains unchanged.
Compile with Java 8, then package SingleSplashAgent.class and
SingleSplashAgent$1.class in a jar with Premain-Class: SingleSplashAgent.
The launcher supplies a blank corner texture and keeps Mojang's default logo.
