// Each guide connects the source chapter to a measurable full-stack experiment.
export const guides = [
  [
    'Setup',
    'Ek clean machine par same result reproduce karna goal hai.',
    'Run the same script twice with a fixed seed. Compare output hashes.',
    'Package a tiny inference endpoint with a locked dependency list.',
    'Can a teammate reproduce the output from a fresh checkout?',
  ],
  [
    'Maths',
    'Vector ko ordered features samjho. Shape aur scale check kiye bina result par bharosa mat karo.',
    'For x = [2,3] and w = [4,−1], the dot product is 2×4 + 3×(−1) = 5. Add bias 1 to get 6. Change only x₁ by 1. Why does the output increase by 4?',
    'Build a vector scoring function with shape checks. Test zeros and mismatched inputs.',
    'How could a feature with large units dominate similarity?',
  ],
  [
    'Machine learning',
    'Pehle baseline banao. Training aur test mein same customer ki duplicate tickets aa gayi toh score misleading hoga.',
    'Of 20 urgent tickets you flag 15 correctly and 5 incorrectly. Precision = 15/20, recall = 15/20. Miss one more urgent ticket while flagging the same number. Recalculate both.',
    'Train a baseline on historical support tickets, split by time and serve scores through an API.',
    'Which fields would leak future outcomes?',
  ],
  [
    'Deep learning',
    'Forward pass se prediction nikalti hai. Backprop batata hai ki kis weight ko kitna badalna chahiye.',
    'Loss L = (w − 4)². At w = 1 the gradient is −6. A step of 0.25 moves w to 2.5 and loss from 9 to 2.25. Repeat with a step of 1.',
    'Overfit a tiny batch first, then train with validation and log the loss curves.',
    'What would distinguish exploding gradients from bad labels?',
  ],
  [
    'Vision',
    'Image ko pixels ki grid samjho. Convolution ek chhota pattern poori image mein dhoondhta hai.',
    'A 32×32 image with a 3×3 filter, stride 2 and no padding gives floor((32−3)/2)+1 = 15 positions per axis. Try padding 1.',
    'Build an image upload endpoint and measure errors on rotated or low-light images.',
    'What if the model learned the background instead of the object?',
  ],
  [
    'Language',
    'Search mein exact words aur meaning dono important hain. Common words ka weight kam karke compare karo.',
    'With 100 documents and 10 matches, IDF = ln(100/10) ≈ 2.30. If all documents match, IDF becomes 0. Compare with a smoothed variant.',
    'Index public documentation and compare keyword and vector search on the same queries.',
    'When would you prefer keyword search over embeddings?',
  ],
  [
    'Speech',
    'Audio ko small windows mein process karo. Window size badalne par latency aur detail dono check karo.',
    'At 16 kHz a 25 ms frame contains 400 samples. A 10 ms hop advances 160 samples. Work out the overlap.',
    'Transcribe a recording you own. Measure delay and word errors on clean and noisy audio.',
    'How would you separate transcription errors from microphone issues?',
  ],
  [
    'Transformers',
    'Query ko sawaal, key ko index aur value ko actual information ki tarah samjho.',
    'With two scaled attention logits [0, ln 3], exponentials are [1,3]. Normalize to [0.25,0.75]. Values [2,6] produce 5. Mask the second token and repeat.',
    'Implement masked attention on a short sequence and verify that future tokens cannot change earlier outputs.',
    'What grows quadratically with context length?',
  ],
  [
    'Generative models',
    'Noise se sample banane ke process ko step by step dekho. Same seed par ek setting badlo.',
    'If xₜ = √0.64 x + √0.36 ε, x = 2 and ε = −1, then xₜ = 1.0. Explain why the coefficients are square roots.',
    'Compare generated samples across fixed seeds and record speed and failure modes.',
    'Why can good visual quality still hide poor diversity?',
  ],
  [
    'Reinforcement learning',
    'Agent ko instant reward aur future benefit ke beech balance banana hota hai.',
    'For rewards [1,2,4] and discount 0.5 the return is 1+1+1 = 3. Change the discount to 0.9 and compare.',
    'Train a toy grid agent and plot reward against a random policy.',
    'Which shortcut would exploit your reward design?',
  ],
  [
    'Language models',
    'Text tokens mein convert hota hai. Model next token ke liye probability distribution deta hai.',
    'For a correct token probability 0.25, loss is −ln(0.25) ≈ 1.386. Doubling the probability decreases loss by ln 2.',
    'Train a tiny model on public text and compare held-out loss against a frequency baseline.',
    'How do you detect memorization?',
  ],
  [
    'LLM apps',
    'RAG mein retrieval aur answer quality ko alag test karo. Galat evidence mila toh pehle search fix karo.',
    'Three of four relevant documents appear in the top five. Precision@5 = 3/5 and recall@5 = 3/4. What changes if you fetch ten and gain one relevant result?',
    'Serve cited answers over public docs. Test unanswered queries and compare retrieval settings.',
    'How do you isolate a retrieval failure from a generation failure?',
  ],
  [
    'Multimodal',
    'Image aur text ko ek shared space mein compare karo. Wrong pairing bhi test karna zaroori hai.',
    'A 224×224 image split into 16×16 non-overlapping patches gives 14² = 196 tokens before any special tokens. Double the resolution.',
    'Build a document viewer that anchors answers to page numbers and bounding boxes.',
    'What does higher resolution cost in a transformer?',
  ],
  [
    'Tools & MCP',
    'Model action propose karega. Actual permission aur input validation server ki responsibility hai.',
    'If each of five independent calls succeeds with probability 0.98, all succeed with probability 0.98⁵ ≈ 0.904. What changes if failures are correlated?',
    'Implement a read-only lookup with typed inputs, validation, timeout and useful errors.',
    'What should the host verify before a tool runs?',
  ],
  [
    'Agents',
    'Agent loop ko bounded state machine ki tarah design karo. Har transition log karo.',
    'A request allows 6,000 tokens. Reserve 1,200 for the answer. At 800 tokens per step, floor(4800/800) = 6 steps remain.',
    'Build a trace viewer for a research workflow with a stop rule and source citations.',
    'How do you avoid repeating a side effect after a crash?',
  ],
  [
    'Autonomous systems',
    'Long-running job mein checkpoints aur approval boundaries define karo.',
    'For 10 independent steps with success 0.95 each, end-to-end success is 0.95¹⁰ ≈ 0.599. Measure how checkpoints change recovery cost.',
    'Implement pause, resume and cancellation for a long-running report generator.',
    'Which actions must wait for a person to approve?',
  ],
  [
    'Multi-agent systems',
    'Multiple workers tabhi useful hain jab coordination ka cost kam ho. Single worker ko baseline rakho.',
    'Three parallel tasks take 2, 5 and 3 seconds. With one second for coordination the ideal total is 6 seconds versus 10 sequentially.',
    'Compare a single worker with parallel workers on identical inputs. Log duplicated work and disagreement.',
    'When does parallelism increase latency?',
  ],
  [
    'Production',
    'Production mein p95 latency, errors aur successful request ka cost saath monitor karo.',
    'A batch costs ₹120 for 100 requests. If 80 succeed, cost per success is ₹1.50. Compare with a cheaper model that fails more often.',
    'Deploy a versioned endpoint, monitor p95 and define a rollback threshold.',
    'How would you find a slow dependency in a request trace?',
  ],
  [
    'Safety & evaluation',
    'Sirf overall average mat dekho. Har important user group aur failure type ka result alag measure karo.',
    'If 90 easy examples pass and 10 hard examples fail, accuracy is 90% but hard-case recall is zero. Set a minimum per category.',
    'Build a regression suite for unsupported claims, privacy and unclear requests. Document manual review boundaries.',
    'Which failure would block release even at high average accuracy?',
  ],
  [
    'Portfolio',
    'Demo ke saath evidence rakho. Baseline, failures, improvement aur trade-offs explain kar paana chahiye.',
    'On 40 fixed cases, 28→34 successes means 70%→85%, a 15 percentage point gain. Inspect which cases regressed.',
    'Deliver a working demo, evaluation report, architecture diagram, README and a two-minute walkthrough.',
    'Which technical decision would you change for ten times the traffic?',
  ],
].map(([title, hindi, math, build, interview]) => ({ title, hindi, math, build, interview }));

export const ticketData = `ticket,day,errors,affected_users,urgent
1,1,0,1,0
2,1,3,2,1
3,2,1,3,0
4,2,6,11,1
5,3,2,2,0
6,3,0,14,1
7,4,1,1,0
8,4,4,7,1
9,5,3,1,0
10,5,1,12,1
11,6,0,2,0
12,6,6,20,1`;
