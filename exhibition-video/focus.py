# Subtle moving indicator under the active architecture step.
def indicator():
    phases=[(84.9,89.7,91.6,95.9),(96.4,98.1,99.9,101.9),(102.4,104.1,105.9,107.9),(108.4,110.1,111.9,113.9)]
    chain='[0:v]null[v0];'
    for i,(a,b,c,d) in enumerate(phases):
        def ease(start):
            return f'(0.5-0.5*cos(PI*clip((t-{start})/0.52,0,1)))'
        x=f'324+543*({ease(b)}+{ease(c)})'
        chain+=f"color=c=0x8bf3bd:s=120x6:r=30:d=120,format=yuva420p,fade=in:st={a}:d=0.36:alpha=1,fade=out:st={d-.36}:d=0.36:alpha=1[p{i}];[v{i}][p{i}]overlay=x='{x}':y=691:enable='between(t,{a},{d})'[v{i+1}];"
    return chain[:-1]
