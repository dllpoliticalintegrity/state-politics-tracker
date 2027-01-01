import sys,json,time; sys.path.insert(0,'pipelines/slcf')
from src.pipeline.scrapers import georgia as g
s=g._make_session()
def t(label,url,p):
    try:
        r=s.post(url,json=p,timeout=40); 
        try: d=r.json(); x=d.get('data') or {}; print(label,r.status_code,'total',x.get('totalItems') if isinstance(x,dict) else x,'items',len(x.get('items') or []) if isinstance(x,dict) else '', {k:v for k,v in d.items() if k!='data'})
        except Exception: print(label,r.status_code,r.text[:200])
    except Exception as e: print(label,repr(e)[:200])
    time.sleep(.3)
C=g.COMMITTEE_ENDPOINT; I=g.IE_ENDPOINT; b=g.IE_BASE_PAYLOAD
pg={"pageNumber":1,"pageSize":5}
t('cand',g.ENTITY_ENDPOINT,pg)
t('comm',C,pg)
t('comm+names',C,dict(pg,filerName="",filerType="",filingCycleId="",filerStatus=""))
t('comm null',C,dict(pg,filerName=None,filerTypeCode=None,sortBy="",sortType=""))
t('comm name a',C,dict(pg,filerName="georgia"))
t('comm PAC',C,dict(pg,filerTypeCode="PAC"))
t('ie 2026',I,dict(b,electionYear="2026",**pg))
t('ie none',I,dict(b,**pg))
t('ie int',I,dict(b,electionYear=2026,**pg))
t('ie null',I,dict({k:None for k in b},sortBy="Transaction Date",sortType="asc",**pg))
t('ie name',I,dict(b,filerName="Georgia",**pg))
t('ie dates',I,dict(b,fromDate="2026-01-01",toDate="2026-12-31",**pg))
t('ie nosort',I,dict({k:v for k,v in b.items() if 'sort' not in k},electionYear="2026",**pg))
print(s.post(g.API_BASE+"/PublicLookup/GetPublicTransactionElectionYearLookup",json={},timeout=30).text[:400])
