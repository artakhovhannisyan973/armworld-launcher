# Forge splash text

SingleSplashAgent.java replaces only the splash drawing method with a fixed
Reloading Resources... label. Forge continues tracking its own progress.
The agent identifies the remapped Forge 1.7.10 class at load time and writes
diagnostics to armworld-splash-agent.log in the game directory.

Compile with Java 8 and package SingleSplashAgent.class and
SingleSplashAgent$1.class in a jar with Premain-Class: SingleSplashAgent.
The original Forge jar remains unchanged.
