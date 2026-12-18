#!/usr/bin/env python3
"""Read-only catalog audit of a pg_dump plain SQL/gzip snapshot. No customer fields retained."""
import argparse, collections, gzip, json, re, unicodedata
from itertools import combinations

FIELDS = {
    'Activity': 'id title type status cityId placeId businessId organizerId eventCategoryId slug'.split(),
    'ActivitySession': 'activityId startsAt withdrawnAt'.split(),
    'EventVenue': 'activityId placeId cityId title addressLine'.split(),
    'Place': 'id cityId title ownerBusinessId'.split(),
    'ModerationLog': 'entityType entityId action createdAt'.split(),
    'ImportedRecord': 'publishedActivityId'.split(),
    'BookingRequest': 'activityId'.split(),
    'ActivitySlugHistory': 'activityId slug'.split(),
    'GscQueryCache': 'property startDate endDate expiresAt'.split(),
}

def norm(value):
    value = unicodedata.normalize('NFKC', value or '').casefold().replace('ё','е')
    return ' '.join(re.findall(r'[\w]+', value))

def read_dump(path):
    rows = collections.defaultdict(list)
    opener = gzip.open if path.endswith('.gz') else open
    columns = None
    with opener(path, 'rt', encoding='utf8') as stream:
        for line in stream:
            if line.startswith('COPY public.'):
                match = re.match(r'^COPY public\."?(\w+)"? \((.+)\) FROM stdin;',line)
                table = match[1] if match else None
                columns = [(i,c.strip(' "')) for i,c in enumerate(match[2].split(',')) if c.strip(' "') in FIELDS.get(table,[])] if match else None
            elif line == '\\.\n':
                columns = None
            elif columns:
                values = line.rstrip('\n').split('\t')
                rows[table].append({c:None if values[i] == r'\N' else values[i] for i,c in columns})
    return rows

def audit(rows):
    events = {r['id']:r for r in rows['Activity'] if r['type']=='EVENT'}
    places = {r['id']:r for r in rows['Place']}
    venues = {r['activityId']:r for r in rows['EventVenue']}
    sessions = collections.defaultdict(set)
    for r in rows['ActivitySession']:
        if r['withdrawnAt'] is None: sessions[r['activityId']].add(r['startsAt'])
    history = collections.defaultdict(list)
    for r in rows['ModerationLog']:
        if r['entityType']=='ACTIVITY': history[r['entityId']].append(r)
    imports = collections.Counter(r['publishedActivityId'] for r in rows['ImportedRecord'])
    bookings = collections.Counter(r['activityId'] for r in rows['BookingRequest'])
    groups = collections.defaultdict(list)
    occurrence_groups = collections.defaultdict(list)
    eligible=0
    for e in events.values():
        if e['status']=='DELETED': continue
        v = venues.get(e['id'],{})
        p = places.get(v.get('placeId') or e['placeId'],{})
        city = v.get('cityId') or e['cityId'] or p.get('cityId')
        location = v.get('placeId') or e['placeId'] or (norm(v.get('title'))+'|'+norm(v.get('addressLine')) if v.get('title') and v.get('addressLine') else None)
        title=norm(e['title'])
        if city and len(title)>=3:
            eligible+=1
            groups[(city,title)].append((e,location))
            if location:
                for start in sessions[e['id']]:
                    occurrence_groups[(city,location,start)].append((e,title))

    exact=[]; recurring=[]; uncertain=[]
    for group in groups.values():
        for (a,loc_a),(b,loc_b) in combinations(group,2):
            same_place=bool(loc_a and loc_a==loc_b)
            overlap=sessions[a['id']] & sessions[b['id']]
            same_org=a['organizerId']==b['organizerId'] and (not a['businessId'] or not b['businessId'] or a['businessId']==b['businessId'])
            pair={'title':a['title'],'ids':[a['id'],b['id']],'statuses':[a['status'],b['status']],'overlapping_sessions':len(overlap),'session_counts':[len(sessions[a['id']]),len(sessions[b['id']])],'imports':imports[a['id']]+imports[b['id']],'bookings':bookings[a['id']]+bookings[b['id']]}
            if same_place and overlap and same_org: exact.append(pair)
            elif same_place and same_org and sessions[a['id']] and sessions[b['id']] and not overlap: recurring.append(pair)
            elif overlap: uncertain.append(pair)
    fuzzy={}
    noise={'спектакль','премьера','концерт','шоу','мастер','класс','мк','квиз'}
    for group in occurrence_groups.values():
        for (a,ta),(b,tb) in combinations(group,2):
            if ta==tb: continue
            x=set(ta.split())-noise; y=set(tb.split())-noise
            if not x or not y or len(x&y)/len(x|y)<0.6: continue
            ids=tuple(sorted([a['id'],b['id']]))
            fuzzy[ids]={'titles':[a['title'],b['title']],'ids':list(ids),'statuses':[a['status'],b['status']]}
    archives=[e for e in events.values() if e['status']=='ARCHIVED']
    archive_review=[e for e in archives if any(log['action']=='APPROVE' for log in history[e['id']])]
    result={'events':len(events),'events_with_active_sessions':sum(bool(sessions[e['id']]) for e in events.values()),'eligible_city_title':eligible,'fuzzy_same_place_time_pairs':len(fuzzy),'fuzzy_examples':list(fuzzy.values())[:12],'statuses':dict(collections.Counter(e['status'] for e in events.values())),'exact_candidate_pairs':len(exact),'exact_candidate_distinct_events':len({i for p in exact for i in p['ids']}),'same_title_place_different_dates_pairs':len(recurring),'uncertain_overlap_pairs':len(uncertain),'archived_total':len(archives),'archive_has_historical_approval':len(archive_review),'archive_without_approval_log':len(archives)-len(archive_review),'gsc_cache_entries':len(rows['GscQueryCache']),'gsc_cache_latest_end_date':max((r['endDate'] for r in rows['GscQueryCache']),default=None),'examples':exact[:12]}
    return result
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__); parser.add_argument('dump'); args=parser.parse_args()
    print(json.dumps(audit(read_dump(args.dump)),ensure_ascii=False,indent=2))
