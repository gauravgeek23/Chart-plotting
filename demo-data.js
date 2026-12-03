// Demo dataset: Bangalore neighbourhoods, rent vs quality of life.
// Positions are approximate, digitised by eye from the reference chart
// "What your Bangalore rent buys you" (rent: bengaluru.rent CC BY 4.0 + findghosla.com;
// life score is that author's opinion). Use it as an example, not as data.

// [name, px, py] in the reference image's pixel space; the axes cross at (872, 1060).
const RAW = [
  ["Richmond Town", 1403, 272], ["Panathur", 163, 366], ["Bellandur", 251, 414],
  ["Kadubeesanahalli", 384, 431], ["Vasanth Nagar", 1270, 535], ["Sarjapur Road", 340, 628],
  ["Indiranagar", 1491, 628], ["Domlur", 1137, 638], ["Cooke Town", 1226, 648],
  ["HRBR Layout", 915, 648], ["HSR Layout", 1048, 687], ["Kasavanahalli", 295, 728],
  ["Brookefield", 827, 728], ["Koramangala", 1137, 728], ["Whitefield", 738, 775],
  ["Hoodi", 650, 813], ["Gunjur", 207, 857], ["Frazer Town", 1137, 880],
  ["Marathahalli", 428, 932], ["CV Raman Nagar", 915, 938], ["Thanisandra", 384, 950],
  ["Hennur", 472, 950], ["Kaggadasapura", 517, 950], ["Kanakapura Road", 872, 950],
  ["Jakkur", 738, 950], ["Bannerghatta Road", 650, 974], ["Sahakar Nagar", 960, 950],
  ["Malleshwaram", 1491, 1024], ["Singasandra", 561, 1050], ["Varthur", 163, 1102],
  ["Electronic City", 650, 1076], ["BTM Layout", 783, 1076], ["Kammanahalli", 827, 1102],
  ["Mahadevapura", 694, 1129], ["Ulsoor", 1270, 1129], ["Hulimavu", 561, 1157],
  ["KR Puram", 605, 1157], ["JP Nagar", 1226, 1157], ["Yelahanka", 960, 1170],
  ["Basavanagudi", 1403, 1184], ["Jayanagar", 1580, 1206], ["Horamavu", 295, 1213],
  ["Begur", 340, 1213], ["Kudlu", 517, 1213], ["Kadugodi", 561, 1213],
  ["Banaswadi", 650, 1213], ["Kalyan Nagar", 783, 1213], ["HBR Layout", 827, 1213],
  ["Wilson Garden", 915, 1213], ["Cox Town", 960, 1213], ["Gottigere", 340, 1242],
  ["Bommanahalli", 473, 1272], ["Kengeri", 738, 1333], ["RR Nagar", 872, 1333],
  ["Hebbal", 783, 1381], ["Uttarahalli", 561, 1397], ["Padmanabhanagar", 1004, 1397],
  ["RT Nagar", 738, 1464], ["Banashankari", 1226, 1464], ["Rajajinagar", 1314, 1464],
  ["Dommasandra", 251, 1499], ["Vijayanagar", 1182, 1517], ["Chandapura", 207, 1535],
  ["Bommasandra", 428, 1535], ["Ramamurthy Nagar", 473, 1535], ["Vidyaranyapura", 650, 1535],
  ["Kumaraswamy Layout", 650, 1520], ["Nagarbhavi", 783, 1535], ["Yeshwanthpur", 872, 1535],
  ["Mathikere", 915, 1535], ["Basaveshwar Nagar", 1048, 1535], ["Jalahalli", 872, 1687],
];

const round1 = (n) => Math.round(n * 10) / 10;

export const DEMO = {
  spec: {
    title: "What your Bangalore rent buys you",
    x: { low: "Worse life", high: "Better life" },
    y: { low: "Cheap", high: "Expensive" },
    centerNote: "Average 2BHK rent of these areas: ₹28k a month",
    source:
      "Demo data, approximate. Rent: median 2BHK, from bengaluru.rent (CC BY 4.0) and findghosla.com. Life: opinion on metro, walking, food, commute and water.",
    shade: "tl",
  },
  points: RAW.map(([name, px, py]) => ({
    name,
    x: round1(((px - 872) / 800) * 10),
    y: round1(((1060 - py) / 800) * 10),
  })),
};
