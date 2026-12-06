import { createContext, useContext } from 'react';

/** Whether the intro is playing over the welcome screen right now. */
export const IntroContext = createContext(false);
export const useIntroPlaying = () => useContext(IntroContext);

// The intro plays once per visit to onboarding. Going back to the welcome screen does not replay
// it, and leaving onboarding resets this, so a re-run from Settings plays it again.
let played = false;
export const hasPlayedIntro = () => played;
export const setIntroPlayed = (value: boolean) => {
  played = value;
};
