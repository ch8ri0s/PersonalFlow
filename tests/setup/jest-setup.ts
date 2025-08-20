import '@testing-library/jest-dom';

// Add TextEncoder/TextDecoder polyfill for jsdom
import { TextEncoder, TextDecoder } from 'util';

global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
