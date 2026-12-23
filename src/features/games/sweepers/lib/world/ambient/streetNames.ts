// Valódi miskolci utcanevek kerületenként az utcatáblákhoz.
// Forrás: OpenStreetMap (© OpenStreetMap közreműködők, ODbL 1.0), Overpass API, 2026-12-11, egyszeri
// csak-olvasó lekérdezés kerületenként: `[out:json];way["highway"]["name"](<bbox>);out tags;`
// bbox (dél, nyugat, észak, kelet):
//   0 MÉH telep (OSM "MÉH telep", Sajószigeti út környéke) 48.1105,20.7975,48.1170,20.8065
//   1 Avas lakótelep                                   48.0860,20.7800,48.0950,20.7920
//   2 Újgyőri főtér / piac                             48.0990,20.7260,48.1040,20.7350
//   3 Vasgyár (Diósgyőr-Vasgyár kolónia)               48.0930,20.7170,48.0990,20.7330
//   4 Búza tér                                          48.1030,20.7880,48.1080,20.7970
//   5 Avasi kilátó (Avasi TV-torony) és környéke        48.0960,20.7710,48.1030,20.7800
// Csak a nevek kerültek át (válogatva, márkanév nélkül); a térkép geometriája nem.

/** District index (see DISTRICT_NAMES) → street names shown on the signs of that district. */
export const STREET_NAMES: readonly (readonly string[])[] = [
  ['Sajószigeti út', 'Besenyői utca', 'Zsigmondy Vilmos utca', 'Állomás utca', 'Sajórajáró utca'],
  ['Középszer utca', 'Szabadságharc utca', 'Mikes Kelemen utca', 'Gyöngyvirág utca', 'Kós Károly utca', 'Ifjúság útja', 'Görgey Artúr utca', 'Eötvös Loránd utca', 'Vezér utca'],
  ['Újgyőri főtér', 'Vasgyári út', 'Andrássy utca', 'Kabók Lajos utca', 'Liszt Ferenc utca', 'Szent Imre tér', 'Kalapács utca', 'Nemzetőr utca'],
  ['Kerpely Antal utca', 'Ógyár tér', 'Pléh Sándor utca', 'Glanzer Miksa utca', 'Felsőszinva utca', 'Alsószinva utca', 'Topiczer János utca', 'Mester utca'],
  ['Búza tér', 'Szentpéteri kapu', 'Zsolcai kapu', 'Arany János tér', 'Bajcsy-Zsilinszky út', 'Szendrei János utca', 'Régiposta utca', 'Katalin utca'],
  ['Toronyalja utca', 'Papszer utca', 'Meggyesalja utca', 'Avasalja utca', 'Rácz György utca', 'Mendikás dűlő', 'Nagy-Avas felső sor', 'Dayka Gábor utca']
];
