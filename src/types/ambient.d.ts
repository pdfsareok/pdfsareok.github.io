declare module 'utif2' {
  export interface TiffIfd {
    width: number;
    height: number;
    [key: string]: unknown;
  }
  const UTIF: {
    decode: (buffer: ArrayBuffer | Uint8Array) => TiffIfd[];
    decodeImage: (buffer: ArrayBuffer | Uint8Array, ifd: TiffIfd) => void;
    toRGBA8: (ifd: TiffIfd) => Uint8Array;
  };
  export default UTIF;
}
