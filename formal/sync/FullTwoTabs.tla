------------------------------ MODULE FullTwoTabs ------------------------------
(* Ana made the group and has it open in two tabs of one phone, sharing its localStorage.   *)
(* The phone has no room for more than one confirmed op until something else frees it. A    *)
(* friend's phone, outside the model, writes one op whenever it likes once the group exists. *)
EXTENDS SyncEngine, TLC

CONSTANTS ana1, ana2

FTPhones == {"ana"}
FTTabs == {ana1, ana2}
FTPhoneOf == [t \in FTTabs |-> "ana"]
\* The tabs are interchangeable, so TLC checks one of each mirrored pair of states.
FTSymmetry == Permutations(FTTabs)
FTOpsOf == [p \in FTPhones |-> <<"created">>]
FTFriendOps == <<"f1", "f2">>
=============================================================================
