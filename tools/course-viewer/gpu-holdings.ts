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

/**
 * What one owner holds on the GPU, part by part. A part is replaced whole: what it held is deleted once its new content
 * is made, and stays where that fails.
 */
export class GpuHoldings {
  readonly #parts = new Map<string, GpuPart>();
  constructor(readonly gl: WebGL2RenderingContext) {}
  /** What `make` makes, held as the part `name` in place of what it held; a failure deletes only what it had made. */
  renew<T>(name: string, make: (part: GpuPart) => T): T {
    const part = new GpuPart(this.gl);
    try {
      const made = make(part);
      this.end(name);
      this.#parts.set(name, part);
      return made;
    } catch (error) {
      part.end();
      throw error;
    }
  }
  /** End the part `name`, or every part. */
  end(name?: string) {
    for (const each of name === undefined ? [...this.#parts.keys()] : [name]) {
      this.#parts.get(each)?.end();
      this.#parts.delete(each);
    }
  }
}
