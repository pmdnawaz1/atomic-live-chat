// https://docs.expo.dev/guides/using-eslint/
import { defineConfig } from 'eslint/config';
import expoConfig from 'eslint-config-expo/flat.js';

export default defineConfig([
  ...expoConfig,
  {
    ignores: ['dist/*', 'node_modules/*', 'scripts/eval/.build/*'],
  },
  {
    // One animation system: every sheet/dialog/pane goes through ui/Sheet.
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-native',
              importNames: ['Modal'],
              message:
                'Use Sheet from src/ui/Sheet.tsx instead of a raw Modal (use fullScreen for editor-style panes).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/ui/Sheet.tsx'],
    rules: { 'no-restricted-imports': 'off' },
  },
]);
