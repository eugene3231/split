----------------------------- MODULE TwoTabsLossy -----------------------------
(* Ana has the group open in two tabs of one phone. A friend's phone, outside the model, writes *)
(* twice, and one fault may lose or repeat a poke, a request or a reply. See TwoTabsLossy.cfg.   *)
EXTENDS SyncEngine, TLC

CONSTANTS ana1, ana2

TLPhones == {"ana"}
TLTabs == {ana1, ana2}
TLPhoneOf == [t \in TLTabs |-> "ana"]
\* The tabs are interchangeable, so TLC checks one of each mirrored pair of states.
TLSymmetry == Permutations(TLTabs)
TLOpsOf == [p \in TLPhones |-> <<"created">>]
TLFriendOps == <<"f1", "f2">>
=============================================================================
