export interface GeocodeResult {
  formattedAddress: string;
  suburb?: string;
  city?: string;
  postcode?: string;
}

export interface LocationProvider {
  reverseGeocode(lat: number, lng: number): Promise<GeocodeResult>;
}

export class MockLocationProvider implements LocationProvider {
  async reverseGeocode(lat: number, lng: number): Promise<GeocodeResult> {
    return {
      formattedAddress: `Coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    };
  }
}
