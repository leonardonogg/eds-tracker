package com.edstracker.account;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AccountBalanceSnapshotRepository extends JpaRepository<AccountBalanceSnapshot, Long> {
}
