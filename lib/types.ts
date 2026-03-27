export type SourceDoc = {
  url: string;
  title: string;
  content: string;
};

export type AdviceResult = {
  requirement: string;
  recommendation: string;
  steps: string[];
  sdk: {
    overview: string;
    files: Array<{ path: string; content: string }>;
  };
  scripts: {
    mdl: string;
    vql: string;
  };
  sources: Array<{ url: string; title: string }>;
};
