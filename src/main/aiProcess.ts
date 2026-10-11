// SPDX-License-Identifier: EUPL-1.2
/**
 * Electron utilityProcess entry. Inference only — never open SQLite (AD-2).
 * Do not import the app logger: electron-log pulls `app` from electron.
 */
import { handleAIProcessRequest } from '../services/ai/process/handleAIProcessRequest';
import { createHuggingFaceInferencePipelines } from '../services/ai/process/huggingFacePipelines';

const parentPort = process.parentPort;
if (!parentPort) {
  throw new Error('aiProcess must run inside Electron utilityProcess');
}

const pipelines = createHuggingFaceInferencePipelines({
  modelsPath: process.env.PERSONALFLOW_MODELS_PATH,
  embeddingModel:
    process.env.PERSONALFLOW_EMBEDDING_MODEL || 'Xenova/all-MiniLM-L6-v2',
  textModel:
    process.env.PERSONALFLOW_TEXT_MODEL || 'onnx-community/gemma-3-1b-it-ONNX',
});

parentPort.on('message', (event) => {
  void handleAIProcessRequest(event.data, pipelines).then((response) => {
    parentPort.postMessage(response);
  });
});
