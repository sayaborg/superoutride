/**
 * A vehicle's solid as its pictures are drawn from it, one entry per surface point, in vehicle coordinates with the
 * origin at the base point (the centre of mass seen from above, on the body's underside plane, the road at rest), x to
 * the right, y up and z forward.
 */
export interface VehicleSolid {
  readonly count: number;
  /** Positions and outward normals, three values per point. */
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** The color at each point, three channels 0–255. */
  readonly colors: Float32Array;
  /** 0 on flat panels, towards 1 on sharp outward edges. */
  readonly edge: Float32Array;
  readonly paint: Uint8Array;
  readonly glass: Uint8Array;
  readonly lamp: Uint8Array;
  /** The outline seen from above: x and z of every column the solid occupies. */
  readonly footprint: Float32Array;
  /** The farthest the solid reaches from the base point's vertical axis, and its height, metres. */
  readonly reach: number;
  readonly height: number;
}
