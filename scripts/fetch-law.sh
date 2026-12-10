#!/bin/sh
# Downloads the law texts, untouched, into law/raw/. Sources: the University of Minnesota Human Rights Library
# and, for the African Charter, the African Commission on Human and Peoples' Rights.
# After this, run: python3 scripts/build-law.py
set -e
cd "$(dirname "$0")/../law/raw"
UA='Mozilla/5.0 (X11; Linux x86_64) EvidenceDesk-law-library (+https://evidencedesk.org)'
U=https://hrlibrary.umn.edu
get() { curl -sSL --max-time 90 -A "$UA" -o "$1" -w "$1 %{http_code} %{size_download}\n" "$2"; sleep 1; }
get udhr.htm $U/instree/b1udhr.htm
get iccpr-op1.htm $U/instree/b4ccprp1.htm
get icescr.htm $U/instree/b2esc.htm
get iccpr.htm $U/instree/b3ccpr.htm
get cerd.htm $U/instree/d1cerd.htm
get cedaw.htm $U/instree/e1cedaw.htm
get cat.htm $U/instree/h2catoc.htm
get ced.htm $U/instree/h4paped.html
get crc.htm $U/instree/k2crc.htm
get refugee.htm $U/instree/v1crs.htm
get genocide.htm $U/instree/x1cppcg.htm
get gc1.htm $U/instree/y1gcacws.htm
get gc2.htm $U/instree/y2gcacws.htm
get gc3.htm $U/instree/y3gctpw.htm
get gc4.htm $U/instree/y4gcpcp.htm
get ap1.htm $U/instree/y5pagc.htm
get ap2.htm $U/instree/y6pagc.htm
get rome.htm $U/instree/Rome_Statute_ICC/romestatute.html
get icty.htm $U/icty/statute.html
get ictr.htm $U/instree/rwandatrib-statute1994.html
get force.htm $U/instree/i2bpuff.htm
get maputo.htm $U/africa/protocol-women2003.html
get achr.htm $U/oasinstr/zoas3con.htm
get achpr-charter.html https://achpr.au.int/en/charter/african-charter-human-and-peoples-rights
