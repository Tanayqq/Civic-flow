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
      formattedAddress: `Near MG Road, Shantalanagar, Bengaluru Central (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      suburb: 'Shantalanagar',
      city: 'Bengaluru',
      postcode: '560001',
    };
  }
}
