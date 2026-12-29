import type { Station } from '../types';

export const BUDAPEST_PLACE_ID = '3054643'; // GeoNames id, same as in stations.json

/** Kept in code, not in the dataset, so a dataset update can never lose it. */
export const KLUBRADIO: Station = {
  id: 'klubradio',
  name: 'Klubrádió',
  urls: [
    'https://stream.klubradio.hu:8443/bpstream', // load balancer, redirects to one of the next three
    'https://hu-stream01.klubradio.hu:8443/bpstream',
    'https://hu-stream02.klubradio.hu:8443/bpstream',
    'https://hu-stream03.klubradio.hu:8443/bpstream',
    'https://a7.asurahosting.com:8160/radio.mp3' // third-party backup
  ],
  placeId: BUDAPEST_PLACE_ID,
  city: 'Budapest',
  country: 'Magyarország',
  countryCode: 'HU',
  lat: 47.498,
  lon: 19.04,
  codec: 'MP3',
  tags: ['közélet', 'hírek', 'beszélgetés'],
  homepage: 'https://www.klubradio.hu/'
};
