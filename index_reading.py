"""Build page word postings and exact topic phrase locations, without distributing OCR text."""
from collections import defaultdict
from pathlib import Path
import sys
import re
from update_text import documents, download, pack
import unicodedata
books = [
 ('20230723_20230723_1551','أصل تسمية الخليج العربي','عباس فاضل السعدي','journal'),
 ('2000_20250917','الوسيط في تاريخ الخليج العربي في العصر الإسلامي','فاروق عمر فوزي','book'),
 ('elshandawily15022','موسوعة تاريخ الخليج العربي','','book'),
 ('drasat-algl','دراسات في تاريخ الخليج العربي الحديث','','book'),
 ('skrdieh_lau_20161230_2114','دراسات في تاريخ الخليج العربي الحديث والمعاصر','عبد القادر حمود عبد العزيز القحطاني','book'),
]
phrases=['عروبة الخليج','عروبة سواحل الخليج','عروبة بحر الخليج','تسمية الخليج','اسم الخليج','عروبة الخليج العربي','عروبة الخليج الفارسي','الهوية العربية للخليج','الطابع العربي للخليج']
def fold(text):
    s=unicodedata.normalize('NFKD',text).lower()
    s=''.join(c for c in s if not unicodedata.category(c).startswith('M') and c!='ـ')
    return ' '.join(re.findall(r'[^\W_]+',s.replace('ى','ي').replace('ة','ه').translate(str.maketrans('٠١٢٣٤٥٦٧٨٩','0123456789'))))
def build(cache):
    result=[]
    for key,title,author,fmt in books:
        path=cache/(key+'.xml')
        xml=path.read_bytes() if path.exists() else download(key,False)
        if not xml:raise ValueError(key)
        terms=defaultdict(list)
        for i,_,text in documents(xml,False):
            line=fold(text)
            for term in sorted(set(line.split())):
                if len(term)<=60:terms[term].append(i)
            for phrase in phrases:
                if re.search(r'(?:^| )[وفبل]?'+fold(phrase)+r'(?: |$)',line):
                    terms['@'+phrase].append(i)
        print(title,i+1,[(k,v[:5]) for k,v in terms.items() if k.startswith('@')])
        result.append([key,title,author,fmt,terms])
    pack(Path('public/indices/reading.bin'),result)
if __name__=='__main__':build(Path(sys.argv[1]))
