/** What one part of an owner's drawing holds on the GPU: made through it and deleted with it, all at once. */
export class GpuPart {
  readonly #deletions: (() => void)[] = [];
  constructor(readonly gl: WebGL2RenderingContext) {}
  #held<T>(made: T, remove: (made: T) => void): T {
    this.#deletions.push(() => remove(made));
    return made;
  }
  texture() {
    return this.#held(this.gl.createTexture(), (made) => this.gl.deleteTexture(made));
  }
  buffer() {
    return this.#held(this.gl.createBuffer(), (made) => this.gl.deleteBuffer(made));
  }
  vertexArray() {
    return this.#held(this.gl.createVertexArray(), (made) => this.gl.deleteVertexArray(made));
  }
  framebuffer() {
    return this.#held(this.gl.createFramebuffer(), (made) => this.gl.deleteFramebuffer(made));
  }
  renderbuffer() {
    return this.#held(this.gl.createRenderbuffer(), (made) => this.gl.deleteRenderbuffer(made));
  }
  end() {
    for (const remove of this.#deletions.splice(0)) remove();
  }
}

/** What one owner holds on the GPU, part by part: a part made anew deletes what it held, and the owner's end all of it. */
export class GpuHoldings {
  readonly #parts = new Map<string, GpuPart>();
  constructor(readonly gl: WebGL2RenderingContext) {}
  /** The part `name`, empty. */
  renew(name: string): GpuPart {
    this.end(name);
    const part = new GpuPart(this.gl);
    this.#parts.set(name, part);
    return part;
  }
  /** End the part `name`, or every part. */
  end(name?: string) {
    for (const each of name === undefined ? [...this.#parts.keys()] : [name]) {
      this.#parts.get(each)?.end();
      this.#parts.delete(each);
    }
  }
}
