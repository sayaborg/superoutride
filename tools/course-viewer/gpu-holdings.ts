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

/** What the GPU could not make: it says so in its errors, not by throwing. */
export class GpuRefusal extends Error {}

/** The errors the GPU has kept since it was last asked, which it then forgets. */
function takeErrors(gl: WebGL2RenderingContext): number[] {
  const errors: number[] = [];
  for (let error = gl.getError(); error !== gl.NO_ERROR; error = gl.getError()) errors.push(error);
  return errors;
}

/**
 * A part and what `make` makes into it, once the GPU has taken all of it: an error it kept (`GpuRefusal`) or one thrown
 * leaves nothing of the part.
 */
export function makePart<T>(gl: WebGL2RenderingContext, make: (part: GpuPart) => T): { part: GpuPart; made: T } {
  const part = new GpuPart(gl);
  // An error of what was drawn before is not this part's.
  takeErrors(gl);
  try {
    const made = make(part);
    const errors = takeErrors(gl);
    if (errors.length)
      throw new GpuRefusal(
        errors.includes(gl.OUT_OF_MEMORY)
          ? 'the GPU has no memory for it'
          : `the GPU refused it (error ${errors.join(', ')})`,
      );
    return { part, made };
  } catch (error) {
    part.end();
    throw error;
  }
}

/**
 * What one owner holds on the GPU, part by part. A part is replaced whole: what it held is deleted once its new content
 * is made (`makePart`), and stays where that fails.
 */
export class GpuHoldings {
  readonly #parts = new Map<string, GpuPart>();
  constructor(readonly gl: WebGL2RenderingContext) {}
  /** What `make` makes, held as the part `name` in place of what it held; a failure deletes only what it had made. */
  renew<T>(name: string, make: (part: GpuPart) => T): T {
    const { part, made } = makePart(this.gl, make);
    this.end(name);
    this.#parts.set(name, part);
    return made;
  }
  /** End the part `name`, or every part. */
  end(name?: string) {
    for (const each of name === undefined ? [...this.#parts.keys()] : [name]) {
      this.#parts.get(each)?.end();
      this.#parts.delete(each);
    }
  }
}
