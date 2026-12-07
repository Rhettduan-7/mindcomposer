_**Inspiration**_

Sometimes I hear a melody in my head and know exactly how I want it to sound. Then I sit down to make it and get stuck. I might not play the instrument I’m hearing, or I might recognize the style immediately but have no idea what to call it. 
Even with an AI music tool, I still have to find the words for something I can already hear.That frustration gave me the idea for Mind Composer. 
What if a pair of headphones could pick up clues about the music I’m imagining and help me turn it into a track I could actually listen to?

_**What it does**_

Mind Composer is a concept for a pair of headphones with a built-in, noninvasive brain–computer interface (BCI). You could connect them to a music app and listen as usual. As songs play, the headphones would record your brain’s electrical activity through scalp EEG. 
By pairing those recordings with the passages you heard, an onboard model could learn how your brain responds to different musical features. When you imagine a phrase of your own, the model would look for familiar patterns. It might estimate that the next note rises, that the phrase has a slow pulse, or that a certain style fits what you have in mind. 
Mind Composer would turn those estimates into a prompt for an AI composition tool such as Eleven Music. You could listen to several takes, pick the closest one, and use your listening responses to help guide the next round.

_**How we built it**_

I designed Mind Composer around a twenty-year horizon. For NeuroHack, I built an interactive website that lets visitors follow an imagined melody through six stages, from the first idea to a playback-and-refinement loop. The site also includes a Listening Room where visitors can audition example tracks. In the local version, they can enter a prompt and generate music through the ElevenLabs Music API.
The project concept and workflow are my own. I worked with OpenAI Codex, which wrote all the code for the website. I defined the design requirements, tested the interactions, debugged issues, and gave feedback through successive revisions. Some of my visual choices, particularly the exploded headset view and the way the workflow presents its components, were inspired by Neuralink’s product demonstrations.

_**Challenges we ran into**_

Building the website went smoothly overall. The hardest part was deciding how to demonstrate the step between recording a brain signal and making a musical decision. I couldn’t build the headset or collect enough EEG data to train and validate a decoder during the hackathon. To make that step concrete, I designed a worked example that visitors can trace through the site. They can see how an estimated rise in pitch and a tempo of 84 BPM would become instructions for the music generator.

_**Accomplishments that we're proud of**_

I’m proud that someone can experience the idea through sound. A visitor can play a short melody, watch its timing alongside an illustrative EEG trace, and follow that same musical idea all the way to a composition prompt. My favorite moment is hearing the resulting take and asking, “Is that what I had in mind?” That brings the project back to the feeling that inspired it.

_**What we learned**_

The most exciting part of my research was discovering how much scientists have already been able to measure. I read about researchers using scalp EEG to match an imagined musical passage to one of several known Bach scores. That result helped me understand both the promise of the idea and the size of the next challenge. Matching a recording to a known passage gives the model a set of candidates. Someone composing an original melody may be imagining a phrase that has never been recorded.
That distinction shaped my design. Even a partial estimate, such as whether a phrase rises or falls, could give a musician something useful to listen to and build on.

_**What's next for Mind Composer**_

My next goal would be to collect a small EEG dataset from volunteers listening to short musical phrases. I’d pair each recording with the exact passage that played and start with one question: Can a model predict whether the next note goes up or down? I’d test it on melodies it had never seen during training.
If that first experiment worked, I’d expand to rhythm and tempo, then try the harder version: have participants imagine the phrases in silence. That would bring Mind Composer one step closer to its original purpose—helping someone hear a melody that, until then, existed only in their head.
