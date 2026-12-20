import { addDays } from './dates.js';
// Ordered by application dependencies. Phase numbers refer to the pinned course catalog.
export const developerPath = [
  {
    name: 'ML for product decisions',
    intro:
      'Treat a prediction like a typed API response. Decide what is known at request time, what the label means and which mistakes cost more.',
    hindi:
      'Pehle decide karo ki prediction ke waqt kaunsa data available hai. Future ki information training mein aa gayi toh result misleading hoga.',
    lessons:
      '2/what-is-machine-learning 2/linear-regression 2/logistic-regression 2/feature-engineering 2/decision-trees 2/ensemble-methods 2/unsupervised-learning 2/model-evaluation 2/bias-variance 2/imbalanced-data 2/ml-pipelines 2/model-monitoring-and-drift',
    build:
      'Build a support-ticket priority API with a rules baseline, train/test split and a precision–recall report. Include two false positives.',
    interview: 'Why might a classifier with 98% accuracy miss every urgent ticket?',
    exercise: 'Return precision for a binary classifier. Return 0 if it predicts no positives.',
    starter: 'def precision(tp, fp):\n    return 0  # replace this line',
    tests: 'assert precision(3,1)==0.75\nassert precision(0,0)==0\nassert precision(1,1)==0.5',
  },
  {
    name: 'Neural networks and training',
    intro: 'A network composes functions. Trace one batch from input tensor to loss and back to the parameter update.',
    hindi: 'Loss prediction ki galti batata hai. Gradient se pata chalta hai ki weight ko kis direction mein badalna hai.',
    lessons:
      '3/the-perceptron 3/multi-layer-networks 3/activation-functions 3/loss-functions 3/backpropagation 3/optimizers 3/regularization 3/intro-to-pytorch 3/debugging-neural-networks',
    build: 'Compare a neural classifier against your ticket baseline. Save training curves, validation metrics and the model version.',
    interview: 'What would you inspect when training loss falls but validation loss rises?',
    exercise: 'Implement one gradient descent step for loss (w - target)².',
    starter: 'def step(w, target, rate):\n    return w',
    tests: 'assert step(0,4,0.25)==2\nassert step(4,2,0.5)==2',
  },
  {
    name: 'Text, search and embeddings',
    intro: 'Start with keyword retrieval in your database. Compare it with a vector search endpoint on the same queries.',
    hindi: 'Search mein exact words aur meaning dono kaam aate hain. Dono ko ek hi question set par compare karo.',
    lessons:
      '5/text-processing 5/bag-of-words-tfidf 5/word-embeddings-word2vec 5/information-retrieval-search 5/embedding-models-deep-dive 5/chunking-strategies-rag 5/attention-mechanism 19/hybrid-retrieval-bm25-dense',
    build: 'Index public docs. Return ranked snippets with source URLs. Measure recall@3 for ten labelled queries.',
    interview: 'When would an exact keyword beat semantic search?',
    exercise: 'Return the dot product of two same-length vectors.',
    starter: 'def dot(a,b):\n    return 0',
    tests: 'assert dot([1,2],[3,4])==11\nassert dot([-1,2],[1,0])==-1',
  },
  {
    name: 'Transformers and language models',
    intro: 'Trace a request through tokenization, attention, logits and decoding. Compare cold and cached generation.',
    hindi: 'Attention se model decide karta hai ki agla token banate waqt kaunse purane tokens par zyada dhyaan dena hai.',
    lessons:
      '7/why-transformers 10/tokenizers 10/building-a-tokenizer 7/self-attention-from-scratch 7/multi-head-attention 7/positional-encoding 7/full-transformer 7/gpt-causal-language-modeling 7/kv-cache-flash-attention 10/pre-training-mini-gpt 10/instruction-tuning-sft 10/evaluation 10/quantization 19/bpe-tokenizer-from-scratch',
    build: 'Implement a small tokenizer. Plot tokens per request for English, Hindi and code, then estimate the cost.',
    interview: 'Why does the KV cache grow during decoding?',
    exercise: 'Build a causal attention mask. Each row can see itself and earlier columns only.',
    starter: 'def mask(n):\n    return []',
    tests: 'assert mask(1)==[[1]]\nassert mask(3)==[[1,0,0],[1,1,0],[1,1,1]]',
  },
  {
    name: 'LLM APIs and reliable RAG',
    intro: 'Use schemas at the model boundary. Give each answer a source and evaluate retrieval separately from generation.',
    hindi: 'Agar sahi document hi nahi mila toh prompt improve karne se pehle retrieval fix karo.',
    lessons:
      '11/prompt-engineering 11/structured-outputs 11/embeddings 11/context-engineering 11/rag 11/advanced-rag 11/evaluation 11/fine-tuning-lora 11/caching-cost 11/guardrails 11/production-app 19/rag-over-codebase',
    build: 'Build a repo Q&A app. Show citations, abstain on unknown answers and test with a held-out question set.',
    interview: 'How do you tell a retrieval failure from a generation failure?',
    exercise: 'Return 1 when the expected document is in the top k ranked results, otherwise 0.',
    starter: 'def hit(ids, expected, k):\n    return 0',
    tests: 'assert hit([2,3,1],3,2)==1\nassert hit([1,2],2,1)==0\nassert hit([1],1,0)==0',
  },
  {
    name: 'Vision, speech and multimodal apps',
    intro: 'Add a file upload and streaming interface. Track decoding cost and confidence for each media type.',
    hindi: 'Image, audio aur text ko model ke input format mein convert karo. Har step ki quality alag check karo.',
    lessons:
      '4/image-fundamentals 4/convolutions-from-scratch 4/transfer-learning 4/ocr-document-understanding 6/audio-fundamentals 6/speech-recognition-asr 8/diffusion-ddpm-from-scratch 12/clip-contrastive-pretraining 12/document-diagram-understanding 19/multimodal-document-qa',
    build: 'Create a document assistant that cites the page and lets a user inspect the source image.',
    interview: 'How would you diagnose a wrong answer on a scanned invoice?',
    exercise: 'Convert a grayscale row to binary pixels using an inclusive threshold.',
    starter: 'def binary(row, threshold):\n    return []',
    tests: 'assert binary([0,127,128,255],128)==[0,0,1,1]\nassert binary([],10)==[]',
  },
  {
    name: 'Tools and MCP',
    intro: 'Design tools like public APIs with explicit schemas, narrow permissions and predictable errors.',
    hindi: 'Model sirf action suggest kare. Permission, input validation aur final execution app decide kare.',
    lessons:
      '11/function-calling 13/the-tool-interface 13/tool-schema-design 13/function-calling-deep-dive 13/mcp-fundamentals 13/building-an-mcp-server 13/building-an-mcp-client 13/mcp-transports 19/mcp-server-with-registry',
    build: 'Expose read-only search over public docs. Test invalid arguments, timeouts and empty results.',
    interview: 'Which checks belong in the host instead of the model?',
    exercise: 'Accept a search request only when q is a non-empty string and it is the sole key.',
    starter: 'def valid(args):\n    return False',
    tests: 'assert valid({"q":"ml"})\nassert not valid({"q":" "})\nassert not valid({"q":1})\nassert not valid({"q":"ok","extra":0})',
  },
  {
    name: 'Agents and durable workflows',
    intro: 'Model an agent as a state machine. Keep a trace and enforce stop conditions before adding multiple workers.',
    hindi: 'Har step ke baad state save karo, retry limit rakho aur decide karo kab insaan ki approval chahiye.',
    lessons:
      '14/the-agent-loop 14/tool-use-and-function-calling 14/memory-virtual-context-memgpt 14/langgraph-stateful-graphs 15/durable-execution 15/cost-governors 16/supervisor-orchestrator-pattern 16/handoffs-and-routines 19/autonomous-research-agent',
    build: 'Ship a research assistant with citations, a step budget and human review before exporting a report.',
    interview: 'How do you resume after a crash without repeating a side effect?',
    exercise: 'Allow another step only if the next cost fits and at least one step remains.',
    starter: 'def proceed(balance, cost, steps):\n    return False',
    tests: 'assert proceed(5,5,1)\nassert not proceed(5,6,2)\nassert not proceed(5,1,0)',
  },
  {
    name: 'Serving and observability',
    intro: 'Compare hosted inference with self-hosting. Measure first-token latency, throughput, errors and cost per successful request.',
    hindi: 'Sirf average response time mat dekho. Slowest users ka experience aur har successful request ka kharcha bhi measure karo.',
    lessons:
      '10/inference-optimization 17/managed-llm-platforms 17/inference-platform-economics 17/vllm-serving-internals 17/gpu-autoscaling-kubernetes 17/inference-metrics-goodput 17/llm-observability 17/prompt-semantic-caching 19/llm-observability-dashboard',
    build: 'Deploy a model endpoint with a latency dashboard, request budget, fallback and rollback procedure.',
    interview: 'What could improve throughput but hurt time to first token?',
    exercise: 'Return the nearest-rank p95 latency of a non-empty list. Round the rank up.',
    starter: 'def p95(times):\n    return 0',
    tests: 'assert p95([7,2,1])==7\nassert p95(list(range(1,21)))==19',
  },
  {
    name: 'Alignment, evaluation and final product',
    intro: 'Treat model changes as releases. Capture failure cases, evaluate trade-offs and document what the product should refuse to do.',
    hindi: 'Ek demo ke baad kaam khatam nahi hota. Har release par purani galtiyon ka test chalao aur limitations likho.',
    lessons:
      '9/mdps-states-actions-rewards 9/reward-modeling-rlhf 10/dpo 18/instruction-following-alignment-signal 18/reward-hacking-goodhart 18/sycophancy-rlhf-amplification 19/eval-pipeline 19/personal-ai-tutor',
    build:
      'Build a personal AI tutor using sample notes. Include a test set, grounded answers, citations, a demo and an architecture decision record.',
    interview: 'Which offline measurements and human reviews would block a release?',
    exercise: 'Return indices where the candidate fails a previously passing case.',
    starter: 'def regressions(before, after):\n    return []',
    tests: 'assert regressions([1,0,1],[0,0,1])==[0]\nassert regressions([1,1],[1,1])==[]',
  },
].map((unit) => ({ ...unit, lessons: unit.lessons.split(' ') }));
export const developerKeys = developerPath.flatMap((unit) => unit.lessons);
export type CoursePath = 'deep' | 'developer' | 'job' | 'all';
export type StudyQuestion = { question: string; options: string[]; correct: number; explanation: string; stage: string };
export type Reading = { body: string; questions: StudyQuestion[]; source: string; license: string };

export function orderCourse<T extends { key: string; inJobPath: boolean }>(all: T[], path: CoursePath): T[] {
  if (path === 'developer') {
    const index = new Map(all.map((l) => [l.key, l]));
    return developerKeys.flatMap((key) => index.get(key) ?? []);
  }
  if (path === 'deep') {
    // Begin with a product example, learn the maths it needs, then return to ML.
    const first = '2/what-is-machine-learning';
    return [...all.filter((l) => l.key === first), ...all.filter((l) => l.key !== first && !l.key.startsWith('0/'))];
  }
  return all.filter((l) => path === 'all' || l.inJobPath);
}

export type CourseEvidence = {
  score?: number;
  lab?: boolean;
  explain?: boolean;
  projectId?: string;
  assignment?: boolean;
  recall?: string;
  due?: string;
  reviews?: number;
};
export function reviewSchedule(attempts: { date: string; pass: boolean }[]) {
  const daily = new Map(attempts.map((a) => [a.date, a.pass]));
  const dates = [...daily.keys()].sort().reverse();
  if (!dates.length) return {};
  let streak = 0;
  for (const day of dates) {
    if (!daily.get(day)) break;
    streak++;
  }
  const last = dates[0]!;
  return { recall: last, reviews: streak, due: addDays(last, [1, 3, 7, 14, 30][Math.min(streak, 4)]!) };
}
