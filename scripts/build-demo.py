# Builds public/samples/demo.json (the library's demo mode) from seed/ads.json.
import json, re
from PIL import Image
slug = lambda s: re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', s.lower()))[:60]
d = json.load(open('seed/ads.json'))
try: NOTES = json.load(open('seed/image-notes.json'))
except FileNotFoundError: NOTES = {}
companies = [{'id': slug(c['name']), 'name': c['name'], 'category': c.get('category', 'Other'), 'mrr': c.get('mrr'),
              'growth': c.get('growth'), 'price': c.get('price'), 'website': 'https://' + c['website'] + '/' if c.get('website') else None, 'logo': c.get('logo')}
             for c in d['companies']]
ads = []
for a in d['ads']:
    name = a['file'].rsplit('.', 1)[0]
    w, h = Image.open('public/samples/' + a['file']).size
    link = a.get('link_url')
    ads.append({'id': name, 'company': slug(a['company']), 'libraryId': a.get('library_id'),
                'platforms': a.get('platforms', ['facebook']), 'headline': a.get('headline', ''),
                'description': a.get('description', ''), 'versions': a.get('versions'), 'impressions': a.get('impressions'), 'lowImpressions': bool(re.match(r'(<|low)', a.get('impressions') or '', re.I)), 'body': a.get('body', ''),
                'cta': a.get('cta', ''), 'link': (link if re.match(r'https?://', link) else 'https://' + link + '/') if link else None, 'start': a.get('start_date'),
                'firstSeen': a.get('first_seen'), 'lastSeen': a.get('end_date') or a.get('first_seen'), 'active': a.get('is_active', True),
                'image': 'samples/' + a['file'], 'w': w, 'h': h, 'notes': a.get('notes', ''), 'types': a.get('types', []), 'look': a.get('image_notes') or NOTES.get(name, '')})
json.dump({'companies': companies, 'ads': ads, 'saved': []}, open('public/samples/demo.json', 'w'), ensure_ascii=False)
print(len(ads), 'demo ads')
