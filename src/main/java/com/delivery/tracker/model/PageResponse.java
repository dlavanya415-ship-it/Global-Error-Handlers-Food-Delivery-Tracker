package com.delivery.tracker.model;

import java.util.List;

public record PageResponse<T>(
        List<T> content,
        int page,
        int size,
        long totalElements,
        int totalPages,
        boolean first,
        boolean last,
        boolean empty,
        String sortBy,
        String sortDir,
        String correlationId,
        TimingMetadata timing
) {
    public static <T> PageResponse<T> of(
            List<T> content,
            int page,
            int size,
            long totalElements,
            String sortBy,
            String sortDir,
            String correlationId,
            TimingMetadata timing
    ) {
        int totalPages = totalElements == 0 ? 0 : (int) Math.ceil((double) totalElements / size);
        boolean isFirst = page == 0;
        boolean isLast = totalPages == 0 || page >= totalPages - 1;
        return new PageResponse<>(
                List.copyOf(content),
                page,
                size,
                totalElements,
                totalPages,
                isFirst,
                isLast,
                content.isEmpty(),
                sortBy,
                sortDir,
                correlationId,
                timing
        );
    }
}
