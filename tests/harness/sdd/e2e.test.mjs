// The whole SDD chain, each stage on the live output of the previous one.
// FREEZE=1 stores the output of every green stage as the fixed input of the stage tests.
import { chainTest } from './lib/stages.mjs';

chainTest();
