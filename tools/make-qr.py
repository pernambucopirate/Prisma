#!/usr/bin/env python3
"""Gera os QR codes da seção Doação (img/qr-*.png).
Uso: pip install qrcode pillow && python3 tools/make-qr.py
Os textos vêm de js/links.js, para não haver duas cópias dos endereços."""
import re, os, qrcode
from qrcode.constants import ERROR_CORRECT_M

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, 'js', 'links.js'), encoding='utf-8').read()
def val(name):
    return re.search(name + r"\s*:\s*'([^']*)'", src).group(1)

def crc16(data: bytes) -> str:
    crc = 0xFFFF
    for b in data:
        crc ^= b << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) if crc & 0x8000 else (crc << 1)
            crc &= 0xFFFF
    return '%04X' % crc

def tlv(tag, value):
    return '%s%02d%s' % (tag, len(value), value)

def pix_payload(key, name, city):
    """BR Code (Pix "copia e cola") estático, sem valor: a pessoa escolhe quanto doar no app do banco."""
    acc = tlv('00', 'BR.GOV.BCB.PIX') + tlv('01', key)
    p = (tlv('00', '01') + tlv('26', acc) + tlv('52', '0000') + tlv('53', '986') + tlv('58', 'BR') +
         tlv('59', name[:25]) + tlv('60', city[:15]) + tlv('62', tlv('05', '***')) + '6304')
    return p + crc16(p.encode('utf-8'))

def save(text, fname):
    qr = qrcode.QRCode(error_correction=ERROR_CORRECT_M, box_size=10, border=2)
    qr.add_data(text); qr.make(fit=True)
    qr.make_image(fill_color='black', back_color='white').save(os.path.join(ROOT, 'img', fname))
    print(fname, '←', text)

pix = pix_payload(val('pixKey'), val('pixName'), val('pixCity'))
save(val('kofi'), 'qr-kofi.png')
save(pix, 'qr-pix.png')
save(val('repo'), 'qr-github.png')
# o app mostra o "copia e cola" do Pix: grava em js/links.js
new = re.sub(r"pixCode\s*:\s*'[^']*'", "pixCode: '" + pix + "'", src)
open(os.path.join(ROOT, 'js', 'links.js'), 'w', encoding='utf-8').write(new)
