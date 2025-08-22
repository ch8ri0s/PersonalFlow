module.exports = {
  '*.{ts,tsx}': [
    'eslint --fix',
    'tsc --noEmit --project tsconfig.json --skipLibCheck'
  ],
  '*.{js,jsx,ts,tsx,json,md}': [
    'prettier --write'
  ]
};