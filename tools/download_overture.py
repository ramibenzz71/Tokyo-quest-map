import sys,time,os
import pyarrow.dataset as ds,pyarrow.parquet as pq,pyarrow.fs as fs,pyarrow.compute as pc
theme,typ=sys.argv[1:3]
kw=dict(anonymous=True,region='us-west-2',connect_timeout=20,request_timeout=60)
if os.environ.get('HTTPS_PROXY'): kw['proxy_options']=os.environ['HTTPS_PROXY']
s3=fs.S3FileSystem(**kw)
p=f'overturemaps-us-west-2/release/2026-11-18.0/theme={theme}/type={typ}/'
t=time.time();d=ds.dataset(p,filesystem=s3,format='parquet')
print(len(d.files),d.schema.names,flush=True)
f=(pc.field('bbox','xmin')>139.55)&(pc.field('bbox','xmax')<139.93)&(pc.field('bbox','ymin')>35.53)&(pc.field('bbox','ymax')<35.82)
want=[c for c in ('id','bbox','names','class','subtype','source_tags','categories','taxonomy','basic_category','confidence','brand','addresses','operating_status','sources') if c in d.schema.names]
tb=d.to_table(columns=want,filter=f)
pq.write_table(tb,f'raw/{typ}.parquet');print(tb.num_rows,time.time()-t)
