// Where well-known areas are, so Zara knows which city a place is in and what is close to it.
// Positions (latitude, longitude): © OpenStreetMap contributors, openstreetmap.org/copyright. A long road has several points.
// Without a position only the city is known. "?" means: only when they also say the city, because the name usually means another place.
export const WHERE = {
  lahore: `
DHA Phase 1: 31.4800,74.3939
DHA Phase 2: 31.4766,74.4052
DHA Phase 3: 31.4740,74.3774
DHA Phase 4: 31.4612,74.3876
DHA Phase 5: 31.4635,74.4104
DHA Phase 6: 31.4716,74.4511
DHA Phase 7: 31.4635,74.4901
DHA Phase 8: 31.4911,74.4449
DHA Phase 9 Prism: 31.4188,74.3790
DHA Phase 9 Town: 31.4429,74.4427
DHA Phase 10: 31.3315,74.4142
DHA Phase 11
DHA EME Sector: 31.4476,74.2142
DHA Phase 13
Bahria Town: 31.3814,74.1863
Bahria Orchard: 31.3048,74.2035
Bahria Nasheman: 31.3199,74.4031
Johar Town: 31.4632,74.2939
Johar Town Phase 1: 31.4632,74.2939
Johar Town Phase 2: 31.4632,74.2939
Wapda Town: 31.4369,74.2700
Wapda Town Phase 1: 31.4369,74.2700
Wapda Town Phase 2: 31.4369,74.2700
Gulberg: 31.5120,74.3430
Gulberg 1
Gulberg 2: 31.5242,74.3471
Gulberg 3: 31.5168,74.3490
Gulberg 4
Gulberg 5
MM Alam Road: 31.5168,74.3490
Valencia: 31.4067,74.2583
Askari 5
Askari 9: 31.5414,74.3920
Askari 10: 31.5354,74.4171
Askari 11: 31.4412,74.4306
Model Town: 31.4836,74.3260
Lake City: 31.3536,74.2527
Garden Town: 31.5017,74.3248
Allama Iqbal Town: 31.5108,74.2880
Faisal Town: 31.4769,74.3049
Township: 31.4565,74.3201
Cantt: 31.5305,74.3611
Park View City: 31.4526,74.2024
State Life: 31.4446,74.3941
Raiwind: 31.2444,74.2138
Raiwind Road: 31.4393,74.2319 / 31.3642,74.2334 / 31.2892,74.2248
Barki: 31.4768,74.5122
Bedian Road: 31.4572,74.4429
Canal View: 31.4779,74.2568
Canal Road: 31.5442,74.3500 / 31.5195,74.3269 / 31.4810,74.2382
Jail Road: 31.5376,74.3378
Ferozepur Road: 31.5184,74.3277 / 31.3523,74.3726
Paragon City: 31.5305,74.4532
Eden City: 31.5076,74.4343
Etihad Town
Al Kabir Town
Architects
Pak Arab
Central Park
LDA City: 31.3497,74.3452
LDA Avenue: 31.4160,74.2049
Izmir Town: 31.4111,74.1770
Sabzazar: 31.5218,74.2701
Samanabad: 31.5395,74.3017
Shadman: 31.5402,74.3270
Ichra: 31.5306,74.3190
Muslim Town: 31.5115,74.3133
Walton: 31.4873,74.3617
Cavalry Ground: 31.5024,74.3692
Green Town: 31.4321,74.3075
NFC: 31.4122,74.2647
Punjab Society: 31.4589,74.3743
Khayaban e Amin: 31.3818,74.2698
PCSIR: 31.4308,74.2909
Tariq Gardens: 31.4204,74.2550
Nasheman e Iqbal: 31.4336,74.2512
Awan Town: 31.5042,74.2632
Mustafa Town: 31.4958,74.2735
Thokar: 31.4810,74.2382
Harbanspura: 31.5751,74.4253
Mughalpura: 31.5649,74.3786
Shalimar
Sui Gas: 31.4511,74.3996
Sukh Chayn Gardens: 31.3915,74.1598
Kahna: 31.3523,74.3726
Shahdara: 31.6153,74.2909
Gulshan e Ravi: 31.5494,74.2811
Anarkali: 31.5679,74.3074`,
  karachi: `
DHA Phase 1: 24.8415,67.0657
DHA Phase 2: 24.8355,67.0589
DHA Phase 4: 24.8232,67.0565
DHA Phase 5: 24.8054,67.0441
DHA Phase 6: 24.7974,67.0616
DHA Phase 7: 24.8155,67.0719
DHA Phase 8: 24.7724,67.0769
DHA City: 25.0249,67.4509
Clifton: 24.8191,67.0262
PECHS: 24.8685,67.0587
Gulshan e Iqbal: 24.9067,67.0987
Gulistan e Johar: 24.9218,67.1308
Nazimabad: 24.9059,67.0307
North Nazimabad: 24.9425,67.0477
Naya Nazimabad: 24.9760,67.0242
Federal B Area: 24.9256,67.0690
Malir: 24.8959,67.1969
Malir Cantt: 24.9519,67.2262
Cantt
Korangi: 24.8207,67.1404
Landhi: 24.8352,67.1774
Saddar: 24.8606,67.0317
Scheme 33: 24.9727,67.1274
Bahria Town: 25.0478,67.3190
Tariq Road: 24.8688,67.0581
Bahadurabad: 24.8823,67.0674
North Karachi: 24.9857,67.0657
Shah Faisal: 24.8811,67.1452
Orangi: 24.9461,67.0129
Surjani: 25.0254,67.0649
Garden East: 24.8820,67.0309
Gulshan e Maymar: 25.0209,67.1323
Lyari: 24.8644,66.9983
Mehmoodabad: 24.8508,67.0730
Model Colony: 24.9068,67.1894`,
  islamabad: `
E-7: 33.7253,73.0454
E-11: 33.6951,72.9724
F-6: 33.7286,73.0735
F-7: 33.7204,73.0561
F-8: 33.7115,73.0396
F-10: 33.6918,73.0067
F-11: 33.6844,72.9895
F-17: 33.6313,72.8803
G-6: 33.7154,73.0856
G-7: 33.7066,73.0690
G-8: 33.6967,73.0509
G-9: 33.6914,73.0307
G-10: 33.6777,73.0187
G-11: 33.6687,72.9987
G-13: 33.6515,72.9621
G-14: 33.6419,72.9475
G-15: 33.6326,72.9230
H-13: 33.6367,72.9755
I-8: 33.6689,73.0730
I-9: 33.6575,73.0556
I-10: 33.6482,73.0369
I-11: 33.6407,73.0207
I-14: 33.6116,72.9674
B-17: 33.6904,72.8286
D-12: 33.7018,72.9486
DHA Phase 1: 33.5414,73.0974
DHA Phase 2: 33.5273,73.1606
DHA Phase 3
DHA Phase 4: 33.5216,73.0774
DHA Phase 5
Bahria Town: 33.5502,73.1239
Bahria Enclave: 33.6877,73.2140
Bani Gala: 33.7101,73.1536
Gulberg Greens: 33.6002,73.2119
Gulberg Residencia: 33.6004,73.2116
?Gulberg: 33.6002,73.2119
Top City: 33.5763,72.8693
Mumtaz City: 33.5886,72.8562
Park View City
Blue Area: 33.7221,73.0788
PWD: 33.5713,73.1448
Soan Garden: 33.5625,73.1535
Ghauri Town: 33.6225,73.1433
Naval Anchorage: 33.5696,73.1959
Chak Shahzad: 33.6643,73.1400
Bhara Kahu: 33.7381,73.1855
Tarnol: 33.6509,72.9104`,
  rawalpindi: `
Bahria Town Phase 1: 33.5701,73.1163
Bahria Town Phase 2
Bahria Town Phase 3
Bahria Town Phase 4: 33.5499,73.1331
Bahria Town Phase 5
Bahria Town Phase 6
Bahria Town Phase 7: 33.5308,73.1180
Bahria Town Phase 8: 33.5013,73.0873
Cantt: 33.5882,73.0480
Chaklala: 33.6009,73.0964
Saddar: 33.5954,73.0512
Satellite Town: 33.6384,73.0697
Askari 14: 33.5422,73.0661
Adyala Road: 33.5584,73.0620
Westridge: 33.6101,73.0219
Gulraiz: 33.5870,73.0992
Korang Town: 33.5774,73.1387
Faisal Town: 33.6082,72.8738
Blue World City: 33.3676,72.8669
Capital Smart City: 33.4408,72.8588`
};
// Other names people use for the same place, in the spelling the search works with.
export const SAME = { bahria: 'bahria town', johar: 'johar town', wapda: 'wapda town', gulshan: 'gulshan e iqbal', 'iqbal town': 'allama iqbal town', 'valencia town': 'valencia', eme: 'dha eme sector', 'dha eme': 'dha eme sector', 'dha phase_12': 'dha eme sector', 'barki road': 'barki', 'park view': 'parkview city', ichhra: 'ichra', 'ghouri town': 'ghauri town', 'ghori town': 'ghauri town', 'bara kahu': 'bhara kahu', 'f b area': 'federal b area', 'fb area': 'federal b area', paragon: 'paragon city', 'canal view society': 'canal view' };
