# Headless LLM Runner (No Electron)

Run dedup + pre-create orchestration and optional public enhancement on JSON fixtures without launching the Electron UI.

## Usage

- Bootstrap sample fixtures:

```
npx ts-node tools/llm-run.ts --bootstrap --dir fixtures/contacts
```

- Run on a directory (auto-seeds `existing.json` and processes `new/*.json`):

```
npx ts-node tools/llm-run.ts --dir fixtures/contacts
```

- Run on a single file:

```
npx ts-node tools/llm-run.ts --file fixtures/contacts/new/dana.json --existing fixtures/contacts/existing.json
```

- Use local ONNX model (if available):

```
npx ts-node tools/llm-run.ts --dir fixtures/contacts --use-local
```

- Skip public enhancement step:

```
npx ts-node tools/llm-run.ts --dir fixtures/contacts --skip-enhancement
```

## Output

Prints a JSON report to stdout with pre-create dedup result (ok/error) and optional public enhancement data for each processed file.
