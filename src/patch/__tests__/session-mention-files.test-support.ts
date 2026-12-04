import type { Item } from './session-mention-picker.test-support.ts';

const PATH_QUERY = /@(?:"(?<tag>[^"]+)|(?<query>\S*))$/u;

export const FILE_TIMINGS = {
  FILE_SUGGESTIONS_DEBOUNCE_MS: 50,
  FILE_SUGGESTIONS_LOADING_DELAY_MS: 100,
};

export function pathQuery({
  sent,
  cursorPosition,
}: {
  sent: { draft: string };
  cursorPosition: number;
}) {
  const match = PATH_QUERY.exec(sent.draft.slice(0, cursorPosition));
  if (match === null) {
    return null;
  }
  return {
    pathQuery: match.groups?.['tag'] ?? match.groups?.['query'] ?? '',
    startIndex: match.index,
    closedTag: match.groups?.['tag'] !== undefined && sent.draft[cursorPosition] === '"',
    draft: sent.draft,
  };
}

export interface Service {
  workingDirectory: string;
  requests: Promise<unknown>[];
  getSuggestions: (query: string) => Promise<{ label: string; value: string }[]>;
  $ODload?: Promise<unknown>;
}

export function newService(): Service {
  const requests: Promise<unknown>[] = [];
  return {
    workingDirectory: '/work',
    requests,
    getSuggestions: async (query: string) => {
      const answer = Promise.resolve([{ label: query, value: query }]);
      requests.push(answer);
      return await answer;
    },
  };
}

export function completeFilePath({ selectedSuggestion }: { selectedSuggestion: Item }) {
  return {
    newText: `@${selectedSuggestion.value} `,
    newCursorPosition: selectedSuggestion.value.length + 2,
  };
}
