package com.maillard.friday.agent;

/** Any of Jarvis's brains: Claude (AgentBrain), or Gemini / Friday on the PC (OpenAiBrain). */
public interface JarvisBrain {
    /** Carry out one task with the tablet's hands. Returns when done, stopped or out of steps. Call off the main thread. */
    void run(String task);
}
