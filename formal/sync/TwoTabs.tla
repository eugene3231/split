-------------------------------- MODULE TwoTabs --------------------------------
(* Ana made the group and has it open in two tabs of one phone, sharing its localStorage.   *)
(* A friend's phone, outside the model, writes one op whenever it likes once the group exists. *)
EXTENDS SyncEngine, TLC

CONSTANTS ana1, ana2

TTPhones == {"ana"}
TTTabs == {ana1, ana2}
TTPhoneOf == [t \in TTTabs |-> "ana"]
\* The tabs are interchangeable, so TLC checks one of each mirrored pair of states.
TTSymmetry == Permutations(TTTabs)
TTOpsOf == [p \in TTPhones |-> <<"created", "a1">>]
TTFriendOps == <<"f1">>
=============================================================================
