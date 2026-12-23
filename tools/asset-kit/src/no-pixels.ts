/** Stands in for gltf-transform's picture library, which nothing here calls. */
const never = () => {
  throw new Error('This picture step is not part of the kit.');
};
export const getPixels = never;
export const savePixels = never;
