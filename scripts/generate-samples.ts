/**
 * Génère des factures d'exemple (PDF avec QR-facture suisse) dans samples/,
 * ainsi que samples/demo-extractions.json utilisé par le mode démo (sans clé API).
 *
 * Usage : npm run samples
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
      invoice_date: "2026-11-27",
      due_date: c.due,
      currency: "CHF",
      total_excl_vat: c.ht,
      total_vat: c.tva,
      total_incl_vat: c.ttc,
      vat_lines: [{ rate: 8.1, base: c.ht, amount: c.tva }],
      iban: "CH4431999123000889012",
      payment_reference: "210000000003139471430009017",
      line_items: [],
      suggested_account: "6570",
      account_reason: "Rappel d'une facture de licences et support informatique.",
      confidence: { ...high, invoice_date: "moyenne" },
      notes: ["Ce document est un rappel pour la facture n° 2026-0418 : vérifier si elle a déjà été saisie ou payée."],
    }),
  },
];

function render(s: Sample): Promise<Computed> {
  const ht = round2(s.lines.reduce((sum, l) => sum + l.qty * l.unit, 0));
  const tva = round05((ht * s.vatRate) / 100);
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
  const fixtures: Record<string, InvoiceExtraction> = {};
  for (const s of samples) {
    const computed = await render(s);
    const sha = createHash("sha256").update(await readFile(path.join(OUT, s.file))).digest("hex");
    fixtures[sha] = s.demo(computed);
    console.log(`✓ ${s.file}  TTC ${fmt(computed.ttc)}`);
  }
  await writeFile(path.join(OUT, "demo-extractions.json"), JSON.stringify(fixtures, null, 2));
  console.log("✓ demo-extractions.json");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
