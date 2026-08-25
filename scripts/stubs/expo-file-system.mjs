export class File {
  constructor() {
    this.exists = false;
    this.uri = "file:///stub";
    this.size = 0;
  }
  create() {}
  write() {}
  delete() {}
  async bytes() { return new Uint8Array(0); }
  static async pickFileAsync() { return null; }
}

export const Paths = { cache: "/stub/cache", document: "/stub/document" };
export const Directory = class {};

export default { File, Paths, Directory };
