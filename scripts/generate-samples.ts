/**
 * Génère des factures d'exemple (PDF avec QR-facture suisse) dans samples/,
 * ainsi que samples/demo-extractions.json utilisé par le mode démo (sans clé API).
 *
 * Usage : npm run samples            (toutes les factures)
 *         npm run samples -- 05      (seulement les fichiers dont le nom contient « 05 »)
 *
 * Toutes les entreprises, adresses et numéros sont fictifs.
 */
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import PDFDocument from "pdfkit";
import { SwissQRBill } from "swissqrbill/pdf";
import type { InvoiceExtraction } from "../lib/schema";

const OUT = path.join(process.cwd(), "samples");

type Line = { description: string; qty: number; unit: number };
type Sample = {
  file: string;
  title?: string;
  supplier: { name: string; street: string; number: string; zip: number; city: string; uid: string; email: string };
  number: string;
  date: string;
  dueDays: number;
  vatRate: number;
  /** TVA imprimée par le fournisseur si elle diffère du calcul correct (erreur volontaire). */
  vatPrinted?: number;
  lines: Line[];
  iban: string;
  reference?: string;
  intro?: string;
  /** Ce que le mode démo renverra (simule une lecture IA, erreurs comprises). */
  demo: (computed: Computed) => InvoiceExtraction;
};
type Computed = { ht: number; tva: number; ttc: number; due: string };

const customer = { name: "Atelier Bise Sàrl", address: "Avenue de Cour", buildingNumber: "12", zip: 1007, city: "Lausanne", country: "CH" };

const round05 = (n: number) => Math.round(n * 20) / 20;
const round2 = (n: number) => Math.round(n * 100) / 100;
const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const fmt = (n: number) => n.toLocaleString("de-CH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/’/g, "'");
const frDate = (iso: string) => iso.split("-").reverse().join(".");

const high = {
  supplier_name: "haute",
  invoice_number: "haute",
  invoice_date: "haute",
  due_date: "haute",
  total_incl_vat: "haute",
  total_vat: "haute",
  iban: "haute",
  payment_reference: "haute",
  suggested_account: "haute",
} as const;

const samples: Sample[] = [
  {
    file: "01-leman-informatique-facture.pdf",
    supplier: {
      name: "Léman Informatique Sàrl",
      street: "Rue du Petit-Chêne",
      number: "18",
      zip: 1003,
      city: "Lausanne",
      uid: "CHE-115.482.909 TVA",
      email: "facturation@leman-informatique.example",
    },
    number: "2026-0418",
    date: "2026-11-20",
    dueDays: 30,
    vatRate: 8.1,
    lines: [
      { description: "Licences Microsoft 365 Business Standard (5 utilisateurs, décembre)", qty: 5, unit: 12.5 },
      { description: "Support informatique — forfait mensuel", qty: 1, unit: 180 },
      { description: "Configuration accès conditionnels Entra ID", qty: 1.5, unit: 140 },
    ],
    iban: "CH4431999123000889012",
    reference: "210000000003139471430009017",
    demo: (c) => ({
      document_type: "facture",
      supplier_name: "Léman Informatique Sàrl",
      supplier_address: "Rue du Petit-Chêne 18, 1003 Lausanne",
      supplier_uid: "CHE-115.482.909 TVA",
      customer_name: "Atelier Bise Sàrl",
      invoice_number: "2026-0418",
      invoice_date: "2026-11-20",
      due_date: c.due,
      currency: "CHF",
      total_excl_vat: c.ht,
      total_vat: c.tva,
      total_incl_vat: c.ttc,
      vat_lines: [{ rate: 8.1, base: c.ht, amount: c.tva }],
      iban: "CH4431999123000889012",
      payment_reference: "210000000003139471430009017",
      line_items: [
        { description: "Licences Microsoft 365 Business Standard (5 utilisateurs, décembre)", quantity: 5, unit_price: 12.5, total: 62.5 },
        { description: "Support informatique — forfait mensuel", quantity: 1, unit_price: 180, total: 180 },
        { description: "Configuration accès conditionnels Entra ID", quantity: 1.5, unit_price: 140, total: 210 },
      ],
      suggested_account: "6570",
      account_reason: "Licences logicielles et support informatique.",
      confidence: high,
      notes: [],
    }),
  },
  {
    file: "02-imprimerie-du-flon-facture.pdf",
    supplier: {
      name: "Imprimerie du Flon SA",
      street: "Voie du Chariot",
      number: "4",
      zip: 1003,
      city: "Lausanne",
      uid: "CHE-238.910.472 TVA",
      email: "compta@imprimerie-flon.example",
    },
    number: "F-77215",
    date: "2026-11-12",
    dueDays: 20,
    vatRate: 7.7, // ancien taux (avant 2024) : doit déclencher une alerte
    lines: [
      { description: "Flyers A5 recto-verso, papier 170 g — 2'000 ex.", qty: 1, unit: 386 },
      { description: "Cartes de visite — 4 collaborateurs × 250 ex.", qty: 4, unit: 48 },
      { description: "Mise en page et BAT", qty: 1, unit: 95 },
    ],
    iban: "CH9300762011623852957",
    reference: "RF18539007547034",
    demo: (c) => ({
      document_type: "facture",
      supplier_name: "Imprimerie du Flon SA",
      supplier_address: "Voie du Chariot 4, 1003 Lausanne",
      supplier_uid: "CHE-238.910.472 TVA",
      customer_name: "Atelier Bise Sàrl",
      invoice_number: "F-77215",
      invoice_date: "2026-11-12",
      due_date: c.due,
      currency: "CHF",
      total_excl_vat: c.ht,
      total_vat: c.tva,
      total_incl_vat: c.ttc,
      vat_lines: [{ rate: 7.7, base: c.ht, amount: c.tva }],
      iban: "CH9300762011623852957",
      payment_reference: "RF18539007547034",
      line_items: [
        { description: "Flyers A5 recto-verso, papier 170 g — 2'000 ex.", quantity: 1, unit_price: 386, total: 386 },
        { description: "Cartes de visite — 4 collaborateurs × 250 ex.", quantity: 4, unit_price: 48, total: 192 },
        { description: "Mise en page et BAT", quantity: 1, unit_price: 95, total: 95 },
      ],
      suggested_account: "6600",
      account_reason: "Impression de supports publicitaires (flyers, cartes de visite).",
      confidence: { ...high, total_vat: "moyenne" },
      notes: [
        "La facture applique un taux de TVA de 7,7 %, alors que le taux normal est de 8,1 % depuis le 1er janvier 2024 : à clarifier avec le fournisseur avant de récupérer l'impôt préalable.",
      ],
    }),
  },
  {
    file: "03-garage-des-alpes-facture.pdf",
    supplier: {
      name: "Garage des Alpes SA",
      street: "Route de Berne",
      number: "52",
      zip: 1010,
      city: "Lausanne",
      uid: "CHE-402.117.359 TVA",
      email: "atelier@garage-alpes.example",
    },
    number: "GA-9031",
    date: "2026-10-28",
    dueDays: 30,
    vatRate: 8.1,
    lines: [
      { description: "Service 60'000 km — VW Caddy VD 412 337", qty: 1, unit: 420 },
      { description: "Pneus hiver 205/55 R16 (pose et équilibrage compris)", qty: 4, unit: 145 },
      { description: "Liquide lave-glace antigel", qty: 2, unit: 9.5 },
    ],
    iban: "CH5604835012345678009",
    intro: "Merci de votre confiance. Facture payable sans déduction.",
    demo: (c) => ({
      document_type: "facture",
      supplier_name: "Garage des Alpes SA",
      supplier_address: "Route de Berne 52, 1010 Lausanne",
      supplier_uid: "CHE-402.117.359 TVA",
      customer_name: "Atelier Bise Sàrl",
      invoice_number: "GA-9031",
      invoice_date: "2026-10-28",
      due_date: c.due,
      currency: "CHF",
      total_excl_vat: c.ht,
      total_vat: c.tva,
      total_incl_vat: c.ttc,
      vat_lines: [{ rate: 8.1, base: c.ht, amount: c.tva }],
      // Lecture volontairement erronée (8 lu comme 3) pour montrer le contrôle humain
      iban: "CH5604835012345673009",
      payment_reference: null,
      line_items: [
        { description: "Service 60'000 km — VW Caddy VD 412 337", quantity: 1, unit_price: 420, total: 420 },
        { description: "Pneus hiver 205/55 R16 (pose et équilibrage compris)", quantity: 4, unit_price: 145, total: 580 },
        { description: "Liquide lave-glace antigel", quantity: 2, unit_price: 9.5, total: 19 },
      ],
      suggested_account: "6200",
      account_reason: "Entretien et pneus d'un véhicule d'entreprise.",
      confidence: { ...high, iban: "moyenne", payment_reference: "basse" },
      notes: ["Un chiffre de l'IBAN est peu lisible dans la section paiement : à vérifier sur le document."],
    }),
  },
  {
    file: "04-leman-informatique-rappel.pdf",
    title: "RAPPEL",
    intro:
      "Sauf erreur de notre part, la facture n° 2026-0418 du 20.11.2026 reste impayée. Merci d'effectuer le paiement dans les 10 jours.",
    supplier: {
      name: "Léman Informatique Sàrl",
      street: "Rue du Petit-Chêne",
      number: "18",
      zip: 1003,
      city: "Lausanne",
      uid: "CHE-115.482.909 TVA",
      email: "facturation@leman-informatique.example",
    },
    number: "2026-0418",
    date: "2026-11-27",
    dueDays: 10,
    vatRate: 8.1,
    lines: [
      { description: "Licences Microsoft 365 Business Standard (5 utilisateurs, décembre)", qty: 5, unit: 12.5 },
      { description: "Support informatique — forfait mensuel", qty: 1, unit: 180 },
      { description: "Configuration accès conditionnels Entra ID", qty: 1.5, unit: 140 },
    ],
    iban: "CH4431999123000889012",
    reference: "210000000003139471430009017",
    demo: (c) => ({
      document_type: "rappel",
      supplier_name: "Léman Informatique Sàrl",
      supplier_address: "Rue du Petit-Chêne 18, 1003 Lausanne",
      supplier_uid: "CHE-115.482.909 TVA",
      customer_name: "Atelier Bise Sàrl",
      invoice_number: "2026-0418",
      // Date de la facture rappelée (« facture n° 2026-0418 du 20.11.2026 »), pas celle du rappel.
      invoice_date: "2026-11-20",
      due_date: c.due,
      currency: "CHF",
      total_excl_vat: c.ht,
      total_vat: c.tva,
      total_incl_vat: c.ttc,
      vat_lines: [{ rate: 8.1, base: c.ht, amount: c.tva }],
      iban: "CH4431999123000889012",
      payment_reference: "210000000003139471430009017",
      line_items: [
        { description: "Licences Microsoft 365 Business Standard (5 utilisateurs, décembre)", quantity: 5, unit_price: 12.5, total: 62.5 },
        { description: "Support informatique — forfait mensuel", quantity: 1, unit_price: 180, total: 180 },
        { description: "Configuration accès conditionnels Entra ID", quantity: 1.5, unit_price: 140, total: 210 },
      ],
      suggested_account: "6570",
      account_reason: "Rappel d'une facture de licences et support informatique.",
      confidence: { ...high, invoice_date: "moyenne" },
      notes: ["Ce document est un rappel pour la facture n° 2026-0418 : vérifier si elle a déjà été saisie ou payée."],
    }),
  },
  {
    // Facture de démonstration : le fournisseur s'est trompé dans le calcul de la TVA
    // (101.25 tapé 110.25). L'IA lit fidèlement le document, le contrôle par le code détecte l'erreur.
    file: "05-traiteur-du-bourg-erreur-tva.pdf",
    supplier: {
      name: "Traiteur du Bourg Sàrl",
      street: "Rue de Bourg",
      number: "27",
      zip: 1003,
      city: "Lausanne",
      uid: "CHE-316.720.455 TVA",
      email: "factures@traiteur-bourg.example",
    },
    number: "TB-2611",
    date: "2026-11-24",
    dueDays: 30,
    vatRate: 8.1,
    vatPrinted: 110.25, // correct : 8,1 % de 1'250.00 = 101.25
    lines: [
      { description: "Apéritif dînatoire — vernissage du 21.11 (25 personnes)", qty: 25, unit: 38 },
      { description: "Forfait boissons sans alcool et vins vaudois", qty: 25, unit: 12 },
    ],
    iban: "CH0600767000512345678",
    demo: (c) => ({
      document_type: "facture",
      supplier_name: "Traiteur du Bourg Sàrl",
      supplier_address: "Rue de Bourg 27, 1003 Lausanne",
      supplier_uid: "CHE-316.720.455 TVA",
      customer_name: "Atelier Bise Sàrl",
      invoice_number: "TB-2611",
      invoice_date: "2026-11-24",
      due_date: c.due,
      currency: "CHF",
      total_excl_vat: c.ht,
      total_vat: c.tva,
      total_incl_vat: c.ttc,
      vat_lines: [{ rate: 8.1, base: c.ht, amount: c.tva }],
      iban: "CH0600767000512345678",
      payment_reference: null,
      line_items: [
        { description: "Apéritif dînatoire — vernissage du 21.11 (25 personnes)", quantity: 25, unit_price: 38, total: 950 },
        { description: "Forfait boissons sans alcool et vins vaudois", quantity: 25, unit_price: 12, total: 300 },
      ],
      suggested_account: "6700",
      account_reason: "Frais de réception (apéritif pour un événement de l'entreprise).",
      confidence: high,
      notes: ["Le montant de TVA indiqué (110.25) ne correspond pas à 8,1 % de 1'250.00 (101.25) : à clarifier avec le fournisseur."],
    }),
  },
  {
    // Facture entièrement correcte (QR-IBAN + référence QR) : tous les contrôles passent au vert.
    file: "06-proprete-lausanne-facture.pdf",
    supplier: {
      name: "Propreté Lausanne SA",
      street: "Avenue de la Gare",
      number: "9",
      zip: 1003,
      city: "Lausanne",
      uid: "CHE-487.215.639 TVA",
      email: "comptabilite@proprete-lausanne.example",
    },
    number: "PL-26-1128",
    date: "2026-11-28",
    dueDays: 30,
    vatRate: 8.1,
    lines: [
      { description: "Nettoyage des bureaux — forfait mensuel novembre (2 passages/semaine)", qty: 1, unit: 640 },
      { description: "Nettoyage des vitres (intérieur et extérieur)", qty: 1, unit: 180 },
      { description: "Fourniture de produits d'hygiène sanitaires", qty: 1, unit: 45.5 },
    ],
    iban: "CH1230808004417503291",
    reference: "000000000002026112800612148",
    demo: (c) => ({
      document_type: "facture",
      supplier_name: "Propreté Lausanne SA",
      supplier_address: "Avenue de la Gare 9, 1003 Lausanne",
      supplier_uid: "CHE-487.215.639 TVA",
      customer_name: "Atelier Bise Sàrl",
      invoice_number: "PL-26-1128",
      invoice_date: "2026-11-28",
      due_date: c.due,
      currency: "CHF",
      total_excl_vat: c.ht,
      total_vat: c.tva,
      total_incl_vat: c.ttc,
      vat_lines: [{ rate: 8.1, base: c.ht, amount: c.tva }],
      iban: "CH1230808004417503291",
      payment_reference: "000000000002026112800612148",
      line_items: [
        { description: "Nettoyage des bureaux — forfait mensuel novembre (2 passages/semaine)", quantity: 1, unit_price: 640, total: 640 },
        { description: "Nettoyage des vitres (intérieur et extérieur)", quantity: 1, unit_price: 180, total: 180 },
        { description: "Fourniture de produits d'hygiène sanitaires", quantity: 1, unit_price: 45.5, total: 45.5 },
      ],
      suggested_account: "6000",
      account_reason: "Nettoyage et entretien des locaux.",
      confidence: high,
      notes: [],
    }),
  },
  {
    // Facture correcte, sans longue référence numérique (IBAN classique, pas de référence QR).
    file: "07-cafe-torrefaction-vaudoise-facture.pdf",
    supplier: {
      name: "Torréfaction Vaudoise Sàrl",
      street: "Rue de l'Ale",
      number: "15",
      zip: 1003,
      city: "Lausanne",
      uid: "CHE-259.183.743 TVA",
      email: "ventes@torrefaction-vaudoise.example",
    },
    number: "CV-4182",
    date: "2026-11-25",
    dueDays: 30,
    vatRate: 2.6,
    lines: [
      { description: "Café en grains « Mélange Léman » — sac de 1 kg", qty: 6, unit: 32 },
      { description: "Thé noir bio — boîte de 100 sachets", qty: 2, unit: 24.5 },
      { description: "Lait d'avoine — carton de 12 x 1 l", qty: 1, unit: 31 },
    ],
    iban: "CH7700235912847361502",
    demo: (c) => ({
      document_type: "facture",
      supplier_name: "Torréfaction Vaudoise Sàrl",
      supplier_address: "Rue de l'Ale 15, 1003 Lausanne",
      supplier_uid: "CHE-259.183.743 TVA",
      customer_name: "Atelier Bise Sàrl",
      invoice_number: "CV-4182",
      invoice_date: "2026-11-25",
      due_date: c.due,
      currency: "CHF",
      total_excl_vat: c.ht,
      total_vat: c.tva,
      total_incl_vat: c.ttc,
      vat_lines: [{ rate: 2.6, base: c.ht, amount: c.tva }],
      iban: "CH7700235912847361502",
      payment_reference: null,
      line_items: [
        { description: "Café en grains « Mélange Léman » — sac de 1 kg", quantity: 6, unit_price: 32, total: 192 },
        { description: "Thé noir bio — boîte de 100 sachets", quantity: 2, unit_price: 24.5, total: 49.0 },
        { description: "Lait d'avoine — carton de 12 x 1 l", quantity: 1, unit_price: 31, total: 31 },
      ],
      suggested_account: "6500",
      account_reason: "Café, thé et boissons pour le bureau (taux réduit 2,6 % sur les denrées alimentaires).",
      confidence: high,
      notes: [],
    }),
  },
  {
    // Facture correcte, sans longue référence numérique (IBAN classique, pas de référence QR).
    file: "08-studio-pixel-riviera-facture.pdf",
    supplier: {
      name: "Studio Pixel Riviera SA",
      street: "Grand-Rue",
      number: "42",
      zip: 1820,
      city: "Montreux",
      uid: "CHE-371.946.524 TVA",
      email: "admin@pixel-riviera.example",
    },
    number: "SPR-2026-87",
    date: "2026-11-26",
    dueDays: 20,
    vatRate: 8.1,
    lines: [
      { description: "Hébergement du site web — abonnement annuel 2027", qty: 1, unit: 240 },
      { description: "Nom de domaine .ch — renouvellement 1 an", qty: 1, unit: 25 },
      { description: "Mise à jour de la page « Équipe » (photos et textes)", qty: 2, unit: 95 },
    ],
    iban: "CH7200483725196048371",
    demo: (c) => ({
      document_type: "facture",
      supplier_name: "Studio Pixel Riviera SA",
      supplier_address: "Grand-Rue 42, 1820 Montreux",
      supplier_uid: "CHE-371.946.524 TVA",
      customer_name: "Atelier Bise Sàrl",
      invoice_number: "SPR-2026-87",
      invoice_date: "2026-11-26",
      due_date: c.due,
      currency: "CHF",
      total_excl_vat: c.ht,
      total_vat: c.tva,
      total_incl_vat: c.ttc,
      vat_lines: [{ rate: 8.1, base: c.ht, amount: c.tva }],
      iban: "CH7200483725196048371",
      payment_reference: null,
      line_items: [
        { description: "Hébergement du site web — abonnement annuel 2027", quantity: 1, unit_price: 240, total: 240 },
        { description: "Nom de domaine .ch — renouvellement 1 an", quantity: 1, unit_price: 25, total: 25 },
        { description: "Mise à jour de la page « Équipe » (photos et textes)", quantity: 2, unit_price: 95, total: 190 },
      ],
      suggested_account: "6570",
      account_reason: "Hébergement web, nom de domaine et maintenance du site.",
      confidence: high,
      notes: [],
    }),
  },
];

function render(s: Sample): Promise<Computed> {
  const ht = round2(s.lines.reduce((sum, l) => sum + l.qty * l.unit, 0));
  const tva = s.vatPrinted ?? round05((ht * s.vatRate) / 100);
  const ttc = round2(ht + tva);
  const due = addDays(s.date, s.dueDays);

  const pdf = new PDFDocument({ size: "A4", margin: 50, info: { Title: `${s.title ?? "Facture"} ${s.number}`, Author: s.supplier.name } });
  const done = new Promise<void>((resolve) => pdf.pipe(createWriteStream(path.join(OUT, s.file))).on("finish", resolve));

  // En-tête fournisseur
  pdf.font("Helvetica-Bold").fontSize(16).fillColor("#1b5b3b").text(s.supplier.name, 50, 50);
  pdf.font("Helvetica").fontSize(9).fillColor("#444")
    .text(`${s.supplier.street} ${s.supplier.number}, ${s.supplier.zip} ${s.supplier.city}`)
    .text(s.supplier.email)
    .text(s.supplier.uid);

  // Adresse client
  pdf.fillColor("#000").fontSize(10)
    .text(customer.name, 340, 140)
    .text(`${customer.address} ${customer.buildingNumber}`, 340)
    .text(`${customer.zip} ${customer.city}`, 340);

  pdf.font("Helvetica-Bold").fontSize(18).text(`${s.title ?? "Facture"} n° ${s.number}`, 50, 220);
  pdf.font("Helvetica").fontSize(10)
    .text(`Date : ${frDate(s.date)}`, 50, 250)
    .text(`Échéance : ${frDate(due)} (${s.dueDays} jours net)`);
  if (s.intro) pdf.moveDown().text(s.intro, { width: 495 });

  // Tableau des positions
  let y = pdf.y + 20;
  const cols = [50, 330, 380, 460];
  pdf.font("Helvetica-Bold").fontSize(9);
  pdf.text("Désignation", cols[0], y).text("Qté", cols[1], y, { width: 40, align: "right" })
    .text("Prix unit.", cols[2], y, { width: 70, align: "right" }).text("Montant CHF", cols[3], y, { width: 85, align: "right" });
  y += 14;
  pdf.moveTo(50, y).lineTo(545, y).strokeColor("#999").stroke();
  pdf.font("Helvetica");
  for (const l of s.lines) {
    y += 6;
    const h = pdf.heightOfString(l.description, { width: 270 });
    pdf.text(l.description, cols[0], y, { width: 270 })
      .text(String(l.qty), cols[1], y, { width: 40, align: "right" })
      .text(fmt(l.unit), cols[2], y, { width: 70, align: "right" })
      .text(fmt(l.qty * l.unit), cols[3], y, { width: 85, align: "right" });
    y += h;
  }
  y += 8;
  pdf.moveTo(330, y).lineTo(545, y).stroke();
  const row = (label: string, value: string, bold = false) => {
    y += 6;
    pdf.font(bold ? "Helvetica-Bold" : "Helvetica").text(label, 330, y, { width: 130 }).text(value, cols[3], y, { width: 85, align: "right" });
    y += 12;
  };
  row("Total HT", fmt(ht));
  row(`TVA ${s.vatRate.toFixed(1)} % sur ${fmt(ht)}`, fmt(tva));
  row("Total TTC CHF", fmt(ttc), true);

  if (!s.reference) {
    pdf.font("Helvetica").fontSize(9).text(`Paiement : IBAN ${s.iban.replace(/(.{4})/g, "$1 ").trim()} — ${s.supplier.name}`, 50, y + 20);
  }

  // QR-facture (section paiement)
  new SwissQRBill(
    {
      amount: ttc,
      currency: "CHF",
      creditor: {
        account: s.iban,
        name: s.supplier.name,
        address: s.supplier.street,
        buildingNumber: s.supplier.number,
        zip: s.supplier.zip,
        city: s.supplier.city,
        country: "CH",
      },
      debtor: customer,
      reference: s.reference,
      message: `${s.title ?? "Facture"} ${s.number}`,
    },
    { language: "FR" },
  ).attachTo(pdf);

  pdf.end();
  return done.then(() => ({ ht, tva, ttc, due }));
}

async function main() {
  const only = process.argv.slice(2);
  const selected = only.length ? samples.filter((s) => only.some((o) => s.file.includes(o))) : samples;
  // Avec un filtre, on complète le fichier existant au lieu de le remplacer.
  const fixturesPath = path.join(OUT, "demo-extractions.json");
  const fixtures: Record<string, InvoiceExtraction> = only.length
    ? JSON.parse(await readFile(fixturesPath, "utf8").catch(() => "{}"))
    : {};
  for (const s of selected) {
    const computed = await render(s);
    const sha = createHash("sha256").update(await readFile(path.join(OUT, s.file))).digest("hex");
    fixtures[sha] = s.demo(computed);
    console.log(`✓ ${s.file}  TTC ${fmt(computed.ttc)}`);
  }
  await writeFile(fixturesPath, JSON.stringify(fixtures, null, 2));
  console.log("✓ demo-extractions.json");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
