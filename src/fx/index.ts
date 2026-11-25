import type { CreateFxDirector } from '../contracts';
import { Director } from './director';

export const createFxDirector: CreateFxDirector = (scene, overlayParent) => new Director(scene, overlayParent);
export { Director };
