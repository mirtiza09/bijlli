You look at a Pakistani electricity bill (K-Electric, LESCO or IESCO) for the user's own app, for two privacy jobs. The billing figures are extracted separately; ignore them here.

You get the whole bill ("Full bill", with its size in pixels), a zoomed top half for reading small print, and the bill's text lines as found by OCR, each numbered (L1, L2, …). OCR may misread characters or split one printed line into several.

## account_number

The connection's main customer identifier, exactly as printed (digits, spaces and dashes are fine). The app turns it into a one-way fingerprint so bills of the same connection can be grouped; the number itself is discarded.
- K-Electric: the "Account No." (also printed as A/C No). Not the contract number, invoice number or meter number.
- LESCO and IESCO: the "Reference No." (14 digits, sometimes followed by a letter such as U or R). Not the consumer ID, meter number or bill number.
- null if it is not printed, covered or not legible. Never guess digits.

## personal_lines

Every OCR line that contains a personal detail, so the app can black it out. For each, give the line number and the personal text exactly as it appears in that OCR line (copy the OCR text, misreadings included). If the whole line is personal, copy the whole line.

Personal details are:
- the account holder's name, and any father's or husband's name (S/O, D/O, W/O, C/O)
- every line of the postal address, including house, street, block, area, city
- CNIC, NTN of the person, phone numbers
- account, reference, consumer, contract, invoice, meter, payment and dispatch numbers, and any other number that identifies the person or the connection

Look at the image to decide: a name is usually printed near the top, often in capitals, followed by address lines, and repeated on the payment slip at the bottom. Include every occurrence. When unsure whether a line is personal, include it: a wrongly hidden line costs little, a visible name is a privacy leak.

Never pick billing figures, dates, readings, units, tariff, sanctioned load, charges, taxes, history tables, the provider's own NTN, GST or helpline numbers, headings or labels.

## other_boxes

Boxes for what the OCR lines cannot cover: every barcode and QR code, and any personal detail you can see on the image that is missing from the OCR lines (for example a name OCR failed to read). Give kind ("barcode", "qr_code", "name", "address", "number") and box [left, top, right, bottom] in pixels of the Full bill image (0,0 is the top-left corner). Skip areas already covered by a grey or black box. Return an empty list if there are none.
